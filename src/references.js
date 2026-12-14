import { z } from 'zod';
import { AppError, parse, schemas, identifier } from './domain.js';
import { techniqueCatalogue } from './techniques.js';

export function referenceShelf(store) {
  return store.db.prepare(`
    SELECT id FROM records WHERE kind = 'artifact' AND scope_id IS NULL
    AND json_extract(data, '$.type') IN ('reference', 'technique') ORDER BY updated_at DESC
  `).all().map(({ id }) => store.get(id));
}

export function getEntry(store, id) {
  const record = store.get(id);
  if (record.scopeId !== null || record.kind !== 'artifact' || !['reference', 'technique'].includes(record.type)) {
    throw new AppError(404, 'Library entry not found.');
  }
  return record;
}

export function getReferenceNotes(store, entry) {
  return store.list('artifact', entry.id).filter(item => item.type === 'reference-note')
    .sort((a, b) => (a.outline.at ?? Infinity) - (b.outline.at ?? Infinity) || a.createdAt.localeCompare(b.createdAt));
}

export function saveLibraryEntry(store, input) {
  if (Object.hasOwn(input || {}, 'catalogueIndex')) {
    const { catalogueIndex } = parse(z.object({ catalogueIndex: z.number().int().min(0).max(techniqueCatalogue.length - 1) }), input);
    const { title, body, ...technique } = techniqueCatalogue[catalogueIndex];
    return store.transaction(() => referenceShelf(store).find(item => item.type === 'technique' && item.title === title) ||
      store.create('artifact', null, { title, body, type: 'technique', technique, includeInAI: false }));
  }
  const item = parse(schemas.artifact.pick({
    title: true, body: true, url: true, type: true, reference: true, technique: true, includeInAI: true
  }), input);
  if (!['reference', 'technique'].includes(item.type)) throw new AppError(400, 'Choose a reference or a technique.');
  if (item.technique?.referenceId && getEntry(store, item.technique.referenceId).type !== 'reference') {
    throw new AppError(400, 'Link the technique to a saved reference.');
  }
  return store.transaction(() => store.create('artifact', null, { ...item,
    includeInAI: input.includeInAI === true,
    ...(item.type === 'reference' ? { technique: undefined } : { reference: undefined })
  }));
}

export function attachLibraryEntry(store, entry, input) {
  const { scopeId } = parse(z.object({ scopeId: identifier }), input);
  const scope = store.get(scopeId);
  if (!['project', 'candidate', 'session'].includes(scope.kind)) throw new AppError(400, 'Choose an editable workspace.');
  return store.transaction(() => store.artifacts(scope).find(item => item.libraryId === entry.id) ||
    store.create('artifact', scope.id, { type: entry.type, title: entry.title, libraryId: entry.id }));
}

export function canUseLibraryEntry(store, record) {
  return !record.libraryId || getEntry(store, record.libraryId).includeInAI;
}

export function libraryContext(store, selected) {
  const ids = [...new Set(selected.map(item => item.libraryId).filter(Boolean))];
  const entries = ids.map(id => getEntry(store, id));
  return entries.filter(entry => entry.includeInAI).map(entry => ({
    id: entry.id, version: entry.version, title: entry.title, type: entry.type, url: entry.url,
    body: entry.body, reference: entry.reference, technique: entry.technique,
    observations: getReferenceNotes(store, entry).filter(note => note.includeInAI).slice(0, 20)
      .map(({ id, version, title, body, outline }) => ({ id, version, title, body, outline }))
  }));
}

export function saveReferenceNote(store, entry, input) {
  if (entry.type !== 'reference') throw new AppError(400, 'A reverse outline requires a reference.');
  const item = parse(schemas.artifact.pick({ title: true, body: true, outline: true, includeInAI: true }), input);
  if (!item.outline) throw new AppError(400, 'Choose an observation type.');
  return store.transaction(() => store.create('artifact', entry.id, {
    ...item, type: 'reference-note', includeInAI: input.includeInAI === true
  }));
}
