import { currentAnswers, visibleQuestion } from './questionnaire.js';

const relevant = {
  discover: ['premise', 'source', 'competitor', 'search-task', 'note', 'feedback', 'answer'],
  questionnaire: ['question', 'answer', 'premise', 'note', 'decision'],
  premise: ['premise', 'answer', 'source', 'claim', 'decision', 'feedback'],
  screening: ['claim', 'source', 'experiment', 'observation', 'competitor', 'decision', 'feedback', 'search-task'],
  research: ['claim', 'source', 'observation', 'experiment', 'competitor', 'dataset', 'search-task'],
  competition: ['competitor', 'reference', 'premise', 'source', 'search-task'],
  relationships: ['relationship', 'claim', 'source', 'premise'],
  experiment: ['experiment', 'claim', 'source', 'observation', 'dataset'],
  comedy: ['comedy', 'beat', 'story-link', 'running-joke', 'script', 'observation', 'feedback', 'technique', 'reference'],
  narrative: ['beat', 'story-link', 'running-joke', 'script', 'claim', 'source', 'experiment', 'observation', 'technique', 'reference'],
  script: ['script', 'beat', 'claim', 'source', 'cue'],
  production: ['script', 'shot', 'cue', 'asset', 'edit'],
  packaging: ['title', 'thumbnail', 'premise', 'script', 'feedback'],
  publication: ['publication', 'title', 'thumbnail', 'script'],
  retrospective: ['retrospective', 'analytics', 'publication', 'feedback', 'decision'],
  chat: []
};

export function contextRecordIds(records, operation) {
  const types = new Set(relevant[operation]);
  const questions = new Map(records.filter(record => record.includeInAI && record.type === 'question')
    .map(record => [record.id, record]));
  const answers = new Map([...currentAnswers(records)].filter(([, record]) => record.includeInAI));
  const available = records.filter(record => {
    if (!record.includeInAI) return false;
    if (record.type === 'question') return visibleQuestion(record, questions, answers);
    if (record.storyLink?.active === false || record.runningJoke?.active === false) return false;
    if (!record.response) return true;
    const parent = questions.get(record.response.questionId);
    return Boolean(parent && answers.get(parent.id)?.id === record.id && visibleQuestion(parent, questions, answers));
  });
  const ordered = available.toSorted((a, b) => Number(types.has(b.type)) - Number(types.has(a.type)) ||
    b.updatedAt.localeCompare(a.updatedAt));
  const byId = new Map(available.map(record => [record.id, record]));
  const chosen = new Set();
  for (const record of ordered) {
    if (chosen.size >= 24) break;
    chosen.add(record.id);
    if (chosen.size < 24 && byId.has(record.response?.questionId)) chosen.add(record.response.questionId);
    const storyIds = record.storyLink ? [record.storyLink.fromId, record.storyLink.toId] :
      record.runningJoke?.occurrenceIds || [];
    for (const id of storyIds) {
      if (chosen.size >= 24) break;
      if (byId.has(id)) chosen.add(id);
    }
    for (const item of record.evidence || []) {
      if (chosen.size >= 24) break;
      if (byId.has(item.sourceId)) chosen.add(item.sourceId);
    }
    if (chosen.size < 24 && record.analytics && byId.has(record.analytics.publicationId)) {
      chosen.add(record.analytics.publicationId);
    }
    if (record.retrospective) {
      for (const id of [record.retrospective.publicationId, ...record.retrospective.snapshots.map(item => item.id)]) {
        if (chosen.size >= 24) break;
        if (byId.has(id)) chosen.add(id);
      }
    }
  }
  return [...chosen];
}
