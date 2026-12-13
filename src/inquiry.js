import { AppError, parse, schemas } from './domain.js';
import { answerInput, searchInput } from './inquiry-schema.js';
import { currentAnswers, defaultQuestion, visibleQuestion } from './questionnaire.js';

const now = () => new Date().toISOString();

export function assignQuestionBranch(store, scopeId, branch, id) {
  if (!branch) return;
  const records = new Map(store.artifacts(store.get(scopeId)).map(item => [item.id, item]));
  const seen = new Set([id]);
  while (branch) {
    const parent = records.get(branch.questionId);
    if (!parent || parent.type !== 'question') throw new AppError(400, 'Choose a question from this workspace.');
    if (seen.has(parent.id)) throw new AppError(400, 'This condition would create a circular branch.');
    seen.add(parent.id);
    branch = parent.question?.branch;
  }
}

function valueMatches(rule, value, records) {
  const filled = text => typeof text === 'string' && Boolean(text.trim());
  const choices = () => Array.isArray(value) && value.length && new Set(value).size === value.length;
  switch (rule.format) {
    case 'text':
    case 'markdown': return filled(value);
    case 'single': return rule.options.includes(value);
    case 'multiple': return choices() && value.every(item => rule.options.includes(item));
    case 'number': return typeof value === 'number';
    case 'scale': return Number.isInteger(value) && value >= 1 && value <= 5;
    case 'entries': return Array.isArray(value) && value.length && value.every(filled);
    case 'records': return choices() && value.every(id => records.some(item => item.id === id && !['question', 'answer'].includes(item.type)));
    case 'comparison': return filled(value?.first) && filled(value?.second) && filled(value?.assessment);
    default: return false;
  }
}

export function answerQuestion(store, scope, input) {
  const { notes, expectedVersion, includeInAI, ...response } = parse(answerInput, input);
  return store.transaction(() => {
    const artifacts = store.artifacts(scope);
    const questions = new Map(artifacts.filter(item => item.type === 'question').map(item => [item.id, item]));
    const question = questions.get(response.questionId);
    if (!question) throw new AppError(404, 'Question not found in this workspace.');
    if (response.questionVersion !== question.version) throw new AppError(409, 'This question was revised. Reload it before answering.');
    const prior = artifacts.find(item => item.type === 'answer' && item.scopeId === scope.id && item.response?.questionId === question.id);
    if ((prior?.version ?? null) !== expectedVersion) throw new AppError(409, 'This answer has a newer revision.');
    if (!visibleQuestion(question, questions, currentAnswers(artifacts))) throw new AppError(409, 'The conditions for this question are unresolved.');
    if (response.state === 'answered') {
      if (!valueMatches(question.question || defaultQuestion, response.value, artifacts)) {
        throw new AppError(400, 'Enter an answer in the question’s required format.');
      }
    } else {
      delete response.value;
    }
    const data = {
      title: question.title, type: 'answer', body: notes, response, includeInAI, relatedIds: [question.id]
    };
    return prior ? store.update(prior.id, data, expectedVersion) : store.create('artifact', scope.id, data);
  });
}

export function queueSearch(store, scope, input) {
  const { query, provider, notes } = parse(searchInput, input);
  const existing = store.list('artifact', scope.id).find(item => item.type === 'search-task' &&
    item.searchTask?.provider === provider && item.searchTask.query.toLowerCase() === query.toLowerCase());
  return existing || store.create('artifact', scope.id, {
    title: query, type: 'search-task', body: notes, searchTask: { query, provider }
  });
}

function resultUrl(value) {
  const url = new URL(value);
  url.hash = '';
  return url.href;
}

export async function executeSearch(store, task, search, signal) {
  const { searchTask: current } = task;
  if (!current || task.type !== 'search-task') throw new AppError(400, 'Choose a saved search.');
  if (current.state === 'closed') throw new AppError(409, 'Reopen the search before running it.');
  let results;
  try {
    const response = await search(current, signal);
    signal.throwIfAborted();
    if (!Array.isArray(response)) throw new Error('Invalid provider response');
    results = response.slice(0, 30).map(record => parse(schemas.artifact, {
      title: record.title, body: record.body, url: record.url, source: record.source, status: 'metadata only',
      type: current.provider === 'youtube' ? 'competitor' : 'source'
    })).filter(item => item.url && item.source);
  } catch (error) {
    if (signal.aborted) throw signal.reason;
    const message = error instanceof AppError && error.status >= 500 ? error.message : 'Search failed. Try again or save a source manually.';
    store.transaction(() => {
      if (store.get(task.id).version === task.version) {
        store.update(task.id, {
          searchTask: { ...current, state: 'failed', triedAt: now(), error: message }
        }, task.version);
      }
    });
    throw new AppError(error.status === 503 ? 503 : 502, message);
  }
  return store.transaction(() => {
    if (store.get(task.id).version !== task.version) throw new AppError(409, 'This search changed while running. Run the current revision to save results.');
    const scope = store.get(task.scopeId);
    const urls = new Map(store.artifacts(scope).filter(item => item.url)
      .map(item => [`${item.type}:${resultUrl(item.url)}`, item]));
    const resultIds = new Set();
    for (const item of results) {
      const key = `${item.type}:${resultUrl(item.url)}`;
      let saved = urls.get(key);
      if (!saved) {
        saved = store.create('artifact', task.scopeId, { ...item, relatedIds: [task.id] });
        urls.set(key, saved);
      }
      resultIds.add(saved.id);
    }
    if (scope.kind === 'candidate' && current.provider === 'crossref' && resultIds.size) {
      const sourceIds = [...new Set([...scope.sourceIds, ...resultIds])].slice(0, 20);
      if (sourceIds.length !== scope.sourceIds.length || scope.evidenceStatus !== 'has source leads') {
        store.update(scope.id, { sourceIds, evidenceStatus: 'has source leads' }, scope.version);
      }
    }
    const updated = store.update(task.id, {
      searchTask: { ...current, state: 'searched', resultIds: [...resultIds], triedAt: now(), error: '' }
    }, task.version);
    return { task: updated, count: resultIds.size };
  });
}
