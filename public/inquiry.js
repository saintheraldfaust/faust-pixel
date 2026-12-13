import { currentAnswers, defaultQuestion, visibleQuestion } from './questionnaire.js';
import { badge, button, checkbox, e, field, link, optionList, select, textarea } from './ui.js';

const names = {
  text: 'Text', markdown: 'Markdown', single: 'Single choice', multiple: 'Multiple choices',
  number: 'Number', scale: 'Scale 1–5', records: 'Workspace records', comparison: 'Comparison', entries: 'Repeatable entries'
};
const searchProviders = configured => optionList([['crossref', 'Crossref publications'],
  ['youtube', configured ? 'YouTube coverage' : 'YouTube coverage (key required)']]);
const providerName = provider => provider === 'youtube' ? 'YouTube' : 'Crossref';
const stateName = value => ({ queued: 'Queued', searched: 'Searched', failed: 'Retry needed', closed: 'Closed' })[value];

function questionForm(question, questions, config) {
  const draft = question?.question || defaultQuestion;
  return `<form data-form="question-definition" data-id="${question?.id || ''}" data-version="${question?.version || ''}">
    ${field('title', 'Question', question?.title, 'required maxlength="300"')}
    ${textarea('body', 'Why ask this?', question?.body)}
    <div class="grid">
      ${select('format', 'Answer format', optionList(config.questionTypes.map(key => [key, names[key]]), draft.format))}
      ${field('example', 'Example or guidance', draft.example)}
    </div>
    ${textarea('options', 'Choices, one per line', draft.options.join('\n'))}
    <fieldset><legend>Branch condition</legend>
      ${select('parent', 'Show after', optionList([['', 'Always show'], ...questions.filter(item => item.id !== question?.id)
        .map(item => [item.id, item.title])], draft.branch?.questionId))}
      ${select('operator', 'When', optionList([['answered', 'It is answered'], ['matches', 'The answer matches']], draft.branch?.operator))}
      ${field('branchValue', 'Matching answer or selected choice', draft.branch?.value)}
    </fieldset>
    <div>${checkbox('optional', 'Optional question', 'yes', draft.optional)}</div>
    <div><button>${question ? 'Save question revision' : 'Add question'}</button></div></form>`;
}

function answerControl(format, options, records, value) {
  switch (format) {
    case 'single':
      return select('value', 'Answer', optionList([['', 'Choose an answer'], ...options], value));
    case 'multiple':
      return `<fieldset><legend>Answer</legend><div class="stack">${options.map(item =>
        checkbox('value', item, item, Array.isArray(value) && value.includes(item))).join('')}</div></fieldset>`;
    case 'number':
      return field('value', 'Answer', typeof value === 'number' ? value : '', 'type="number" step="any"');
    case 'scale':
      return select('value', 'Answer', optionList([['', 'Choose a rating'], '1', '2', '3', '4', '5'], String(value ?? '')));
    case 'records':
      return `<label class="field">Workspace records<select multiple name="value" size="4">${records.filter(item => !['question', 'answer'].includes(item.type))
        .map(item => `<option value="${item.id}" ${Array.isArray(value) && value.includes(item.id) ? 'selected' : ''}>${e(item.title)} · ${e(item.type)}</option>`).join('')}
        </select></label>`;
    case 'comparison':
      return `<div class="grid">${textarea('first', 'First option', value?.first)}${textarea('second', 'Second option', value?.second)}</div>
        ${textarea('assessment', 'Comparison', value?.assessment)}`;
    case 'entries':
      return textarea('value', 'Answer entries, one per line', Array.isArray(value) ? value.join('\n') : '');
    default:
      return textarea('value', format === 'markdown' ? 'Answer in Markdown' : 'Answer', typeof value === 'string' ? value : '');
  }
}

function presentAnswer(value) {
  if (Array.isArray(value)) return value.join('\n');
  if (typeof value === 'object' && value) return [value.first, value.second, value.assessment].join('\n\n');
  return value ?? '';
}

function responseCard(question, answer, scope, config) {
  const definition = question.question || defaultQuestion;
  const response = answer?.response;
  const current = answer?.scopeId === scope.record.id;
  const stale = response && response.questionVersion !== question.version;
  return `<article class="record">
    <h3>${e(question.title)}</h3>
    <div class="meta">${response ? badge(response.state) : badge('Open')}
      ${definition.optional ? badge('Optional') : ''}
      ${answer && !current ? badge('From discovery') : ''}</div>
    ${question.body ? `<p class="prose">${e(question.body)}</p>` : ''}
    ${definition.example ? `<p><small>${e(definition.example)}</small></p>` : ''}
    ${stale ? `<div class="script-original"><small>Answer to question revision ${response.questionVersion}</small>
      <div class="prose">${e(presentAnswer(response.value))}</div></div>` : ''}
    <details ${answer ? '' : 'open'}><summary>${answer ? 'Edit answer' : 'Answer question'}</summary>
      <form data-form="question-response" data-id="${question.id}" data-question-version="${question.version}"
        data-version="${current ? answer.version : ''}" data-format="${definition.format}">
        ${select('state', 'Response status', optionList(config.answerStates, response?.state || 'answered'))}
        ${answerControl(definition.format, definition.options, scope.artifacts, stale ? null : response?.value)}
        ${textarea('notes', 'Notes', answer?.body)}
        <div>${checkbox('includeInAI', 'Include this answer in AI context', 'yes', answer?.includeInAI ?? true)}</div>
        <div class="row"><button>Save answer</button>
          ${answer && answer.includeInAI && question.includeInAI ? button('discuss-answer', 'Discuss with assistant', answer.id, 'quiet') : ''}
          ${answer ? button('answer-history', 'Answer history', answer.id, 'quiet') : ''}</div>
      </form><div data-answer-history="${answer?.id || ''}"></div></details>
    ${question.scopeId === scope.record.id ? `<details class="record"><summary>Question settings</summary>
      ${questionForm(question, scope.artifacts.filter(item => item.type === 'question'), config)}</details>` : ''}
  </article>`;
}

export function questionnairePanel(scope, config) {
  const questions = scope.artifacts.filter(item => item.type === 'question').slice().reverse();
  const questionIndex = new Map(questions.map(item => [item.id, item]));
  const answers = currentAnswers(scope.artifacts);
  const visible = questions.filter(question => visibleQuestion(question, questionIndex, answers));
  const pending = questions.filter(question => !visible.includes(question));
  return `<section class="card"><h2>Questionnaire</h2>
    ${visible.map(question => responseCard(question, answers.get(question.id), scope, config)).join('') ||
      '<p class="muted">Add a question or use the creative assistant to propose questions from the active methodology.</p>'}
    ${pending.length ? `<details class="record"><summary>Questions waiting on earlier answers</summary>
      ${pending.map(question => `<div class="record"><strong>${e(question.title)}</strong>
        <p><small>Depends on ${e(questionIndex.get(question.question?.branch?.questionId)?.title)}</small></p>
        ${question.scopeId === scope.record.id ? questionForm(question, questions, config) : ''}</div>`).join('')}</details>` : ''}
    <details class="record"><summary>Add a question</summary>${questionForm(null, questions, config)}</details>
  </section>`;
}

export function questionDefinition(values, data) {
  return {
    format: values.format, options: ['single', 'multiple'].includes(values.format) ? values.options.split(/\r?\n/).map(value => value.trim()).filter(Boolean) : [],
    example: values.example, optional: data.has('optional'),
    branch: values.parent ? { questionId: values.parent, operator: values.operator, value: values.branchValue } : null
  };
}

export function questionAnswer(format, values, data) {
  if (values.state !== 'answered') return undefined;
  if (['multiple', 'records'].includes(format)) return data.getAll('value');
  if (['scale', 'number'].includes(format)) return values.value === '' ? undefined : Number(values.value);
  if (format === 'entries') return values.value.split(/\r?\n/).filter(value => value.trim());
  if (format === 'comparison') return { first: values.first, second: values.second, assessment: values.assessment };
  return values.value;
}

export function answerHistory(rows) {
  return rows.map(row => `<div class="record">
    <small>Version ${row.version} · ${e(row.data.response?.state || 'Saved')}</small>
    <div class="prose">${e(presentAnswer(row.data.response?.value))}</div>
    ${row.data.body ? `<p class="prose">${e(row.data.body)}</p>` : ''}
  </div>`).join('');
}

export function searchQueuePanel(scope, config) {
  const recordsById = new Map(scope.artifacts.map(item => [item.id, item]));
  const tasks = scope.artifacts.filter(item => item.type === 'search-task' && item.searchTask);
  const seeds = scope.record.researchQuestions || [];
  return `<section class="card"><h2>Saved research queue</h2>
    ${seeds.length ? `<details class="record"><summary>Research questions from discovery</summary>
      ${seeds.map(question => `<div class="record">${e(question)} <div>${button('prefill-search', 'Use as query', question.slice(0, 300), 'quiet')}</div></div>`).join('')}</details>` : ''}
    <form data-form="queue-search">
      ${field('query', 'Search query', '', 'required maxlength="300"')}${select('provider', 'Search provider', searchProviders(config.competitionSearch))}
      ${textarea('notes', 'What do you want to verify?')}
      <div><button>Save search</button></div>
    </form>
    ${tasks.map(task => {
      const saved = task.searchTask;
      const results = saved.resultIds.map(id => recordsById.get(id)).filter(Boolean);
      return `<details class="record" ${saved.state === 'failed' ? 'open' : ''}>
        <summary>${e(saved.query)} <small>· ${e(providerName(saved.provider))} · ${e(stateName(saved.state))}</small></summary>
        ${task.body ? `<p class="prose">${e(task.body)}</p>` : ''}
        ${saved.triedAt ? `<p><small>Last search ${e(new Date(saved.triedAt).toLocaleString())}</small></p>` : ''}
        ${saved.error ? `<p class="error">${e(saved.error)}</p>` : ''}
        ${saved.state === 'searched' && !results.length ? '<p>No metadata results were returned.</p>' : ''}
        ${results.length ? `<ul>${results.map(item => `<li>${button('open-source-record', item.title, item.id, 'quiet')} · ${e(item.status)}</li>`).join('')}</ul>` : ''}
        <div class="row">
          ${saved.state === 'closed' ? button('search-state', 'Reopen search', `${task.id}/${task.version}/queued`) :
            button('run-saved-search', `Search ${providerName(saved.provider)} and save leads`, `${task.id}/${task.version}`, 'primary') +
            button('search-state', 'Close search', `${task.id}/${task.version}/closed`, 'quiet')}
        </div>
      </details>`;
    }).join('')}
  </section>`;
}

export function discoverQueue(workspace, scopeLink) {
  const scopes = new Map([...workspace.projects, ...workspace.candidates, ...workspace.sessions].map(item => [item.id, item]));
  const tasks = workspace.researchQueue.filter(task => scopes.has(task.scopeId));
  if (!tasks.length) return '';
  return `<section class="section card"><h2>Research queue</h2>${tasks.map(task => `<div class="record">
    ${link(scopeLink(scopes.get(task.scopeId), 'research'), task.title, 'muted')}
    <small> · ${e(scopes.get(task.scopeId).title)} · ${e(stateName(task.searchTask.state))}</small></div>`).join('')}</section>`;
}

const auditLabels = {
  premise: 'Premise or promise', audience: 'Intended audience', investigation: 'Central investigation',
  narrative: 'Narrative approach', comedy: 'Comic approach', evidence: 'Research strengths and limitations',
  opportunity: 'What can our treatment contribute?'
};

export function competitorFields(item) {
  if (item.type !== 'competitor') return '';
  const audit = item.competition || {};
  return `<details><summary>Coverage review</summary>
    ${select('competitionAccess', 'Material reviewed', optionList(['Metadata', 'Transcript', 'Viewed coverage', 'Read coverage'], audit.access))}
    ${Object.entries(auditLabels).map(([key, title]) => textarea(`competition-${key}`, title, audit[key])).join('')}
    ${select('competitionOriginality', 'Main opportunity for originality', optionList(
      ['Undecided', 'Subject', 'Investigation', 'Experiment', 'Interpretation', 'Presentation'], audit.originality))}
  </details>`;
}

export function competitorChanges(values, type) {
  return type === 'competitor' ? { competition: {
    access: values.competitionAccess, originality: values.competitionOriginality,
    ...Object.fromEntries(Object.keys(auditLabels).map(key => [key, values[`competition-${key}`]]))
  } } : {};
}
