import { z } from 'zod';
import { AppError, operations, parse, pillar, title } from './domain.js';
import { retrospectiveInput } from './retrospective-schema.js';

export function saveRetrospective(store, project, input) {
  const { id, version, publicationId, snapshotIds, satisfaction, notes, includeInAI, refreshEvidence } = parse(retrospectiveInput, input);
  if (project.kind !== 'project') throw new AppError(400, 'Choose a project to review.');
  return store.transaction(() => {
    const publication = store.get(publicationId);
    if (publication.type !== 'publication' || publication.scopeId !== project.id) {
      throw new AppError(400, 'Choose a publication from this project.');
    }
    if (!satisfaction && !Object.values(notes).some(text => text.trim()) && !snapshotIds.length) {
      throw new AppError(400, 'Add a reflection, a satisfaction rating or dated analytics.');
    }
    const existing = id ? store.get(id) : null;
    if (existing && (existing.type !== 'retrospective' || existing.scopeId !== project.id || !existing.retrospective)) {
      throw new AppError(404, 'Publication review not found.');
    }
    const previous = refreshEvidence || existing?.retrospective.publicationId !== publicationId ? null : existing.retrospective;
    const snapshots = [...new Set(snapshotIds)].map(snapshotId => {
      const record = store.get(snapshotId);
      if (record.scopeId !== project.id || record.type !== 'analytics' || record.analytics?.publicationId !== publicationId) {
        throw new AppError(400, 'Choose snapshots of this publication.');
      }
      return previous?.snapshots.find(item => item.id === record.id) || { id: record.id, version: record.version };
    });
    const data = {
      type: 'retrospective', title: `Retrospective · ${publication.title}`.slice(0, 300), includeInAI,
      retrospective: { publicationId, publicationVersion: previous?.publicationVersion ?? publication.version, snapshots, satisfaction, notes },
      relatedIds: [publicationId, ...snapshots.map(item => item.id)].slice(0, 30)
    };
    return existing ? store.update(id, data, version) : store.create('artifact', project.id, data);
  });
}

function reviewedPublication(store, data) {
  const saved = store.revision(data.publicationId, data.publicationVersion);
  return { id: data.publicationId, version: data.publicationVersion, title: saved.title, ...saved.publication };
}

function reviewedSnapshot(store, item, publication) {
  const analytics = store.revision(item.id, item.version).analytics;
  const days = date => Date.parse(date) / 86_400_000;
  const ageAtStart = publication?.publishedAt ? days(analytics.start) - days(publication.publishedAt) : null;
  const ageAtEnd = publication?.publishedAt ? days(analytics.end) - days(publication.publishedAt) : null;
  return { ...item, ...analytics, ageAtStart, ageAtEnd };
}

export function reviewEvidence(store, record, availableIds) {
  const review = record.retrospective;
  const publication = reviewedPublication(store, review);
  return {
    id: record.id, version: record.version, satisfaction: review.satisfaction, notes: review.notes,
    ...(!availableIds || availableIds.has(publication.id) ? { publication } : {}),
    snapshots: review.snapshots.filter(item => !availableIds || availableIds.has(item.id)).map(item =>
      reviewedSnapshot(store, item, !availableIds || availableIds.has(publication.id) ? publication : null))
  };
}

export function proposeLesson(store, review, value, runId) {
  if (!review.retrospective || review.type !== 'retrospective' || store.get(review.scopeId).kind !== 'project') {
    throw new AppError(400, 'Choose a saved publication review.');
  }
  const input = parse(z.object({
    title, body: z.string().trim().min(1).max(12000), pillar: pillar.nullish(),
    operation: z.enum(Object.keys(operations)).nullish()
  }), value);
  return store.create('memory', null, { ...input, status: 'proposed',
    origin: { projectId: review.scopeId, retrospectiveId: review.id, retrospectiveVersion: review.version, runId }
  });
}
