const relevant = {
  discover: ['premise', 'source', 'competitor', 'note', 'feedback'],
  questionnaire: ['question', 'answer', 'premise', 'note', 'decision'],
  premise: ['premise', 'answer', 'source', 'claim', 'decision', 'feedback'],
  research: ['claim', 'source', 'observation', 'experiment', 'competitor', 'dataset'],
  competition: ['competitor', 'reference', 'premise', 'source'],
  relationships: ['relationship', 'claim', 'source', 'premise'],
  experiment: ['experiment', 'claim', 'source', 'observation', 'dataset'],
  comedy: ['comedy', 'beat', 'script', 'observation', 'feedback'],
  narrative: ['beat', 'script', 'claim', 'source', 'experiment', 'observation'],
  script: ['script', 'beat', 'claim', 'source', 'cue'],
  production: ['script', 'shot', 'cue', 'asset', 'edit'],
  packaging: ['title', 'thumbnail', 'premise', 'script', 'feedback'],
  publication: ['publication', 'title', 'thumbnail', 'script'],
  retrospective: ['retrospective', 'analytics', 'publication', 'feedback', 'decision'],
  chat: []
};

export function contextRecordIds(records, operation) {
  const types = new Set(relevant[operation]);
  const available = records.filter(record => record.includeInAI);
  const ordered = available.toSorted((a, b) => Number(types.has(b.type)) - Number(types.has(a.type)) ||
    b.updatedAt.localeCompare(a.updatedAt));
  const byId = new Map(available.map(record => [record.id, record]));
  const chosen = new Set();
  for (const record of ordered) {
    if (chosen.size >= 24) break;
    chosen.add(record.id);
    for (const item of record.evidence || []) {
      if (chosen.size >= 24) break;
      if (byId.has(item.sourceId)) chosen.add(item.sourceId);
    }
    if (chosen.size < 24 && record.analytics && byId.has(record.analytics.publicationId)) {
      chosen.add(record.analytics.publicationId);
    }
  }
  return [...chosen];
}
