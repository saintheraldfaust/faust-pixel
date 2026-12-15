import { AppError, parse, schemas } from './domain.js';
import { validateDocument } from './methodology.js';
import { sha256 } from './store.js';
import { mediaType } from './media.js';
import { backupLimit, mediaSchema, uploadLimit } from './studio-schema.js';
import { z } from 'zod';

const identifier = z.uuid();
const timestamp = z.iso.datetime();
const json = z.string();
const digest = z.string().regex(/^[a-f\d]{64}$/);
const kinds = z.enum(Object.keys(schemas));
const docId = z.string().regex(/^(creator|shared|pillar)\.[a-z0-9.-]+$/);
const version = z.number().int().positive();
const definitions = {
  records: z.object({ id: identifier, kind: kinds, scope_id: identifier.nullable(), data: json,
    version, created_at: timestamp, updated_at: timestamp }),
  record_revisions: z.object({ record_id: identifier, version, data: json, created_at: timestamp }),
  documents: z.object({ id: docId, metadata: json, active: digest.nullable() }),
  document_revisions: z.object({ document_id: docId, hash: digest, content: z.string(),
    provenance: z.string(), created_at: timestamp }),
  runs: z.object({ id: identifier, scope_id: identifier, operation: z.string(), trace: json,
    status: z.enum(['running', 'completed', 'cancelled', 'failed']), created_at: timestamp, result: json.nullable() })
};
const tables = Object.keys(definitions);
const backupSchema = z.object({
  format: z.enum(['sys-revise/2', 'faust-pixel/1', 'faust-pixel/2']),
  tables: z.object(Object.fromEntries(tables.map(name => [name, z.array(definitions[name]).max(100000)]))),
  media: z.array(z.object({
    hash: digest, bytes: z.string().max(Math.ceil(uploadLimit / 3) * 4)
  })).max(100000).default([])
});

export function exportBackup(store) {
  const size = store.db.prepare('SELECT sum(length(bytes)) AS size FROM media_blobs').get().size || 0;
  if (size * 4 / 3 > backupLimit) throw new AppError(413, 'This workspace exceeds the JSON backup limit. Use the SQLite backup download.');
  return {
    format: 'sys-revise/2',
    tables: Object.fromEntries(tables.map(table => [table, store.db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()])),
    media: store.db.prepare('SELECT hash, bytes FROM media_blobs ORDER BY rowid').all()
      .map(({ hash, bytes }) => ({ hash, bytes: Buffer.from(bytes).toString('base64') }))
  };
}

export function importBackup(store, input) {
  const { tables: data, media } = parse(backupSchema, input);
  const records = new Map(data.records.map(record => [record.id, record]));
  const revisions = new Map(data.record_revisions.map(row => [`${row.record_id}:${row.version}`, row]));
  const documents = new Map(data.documents.map(row => [row.id, row]));
  const documentRevisions = new Map(data.document_revisions.map(row => [`${row.document_id}:${row.hash}`, row]));
  const runs = new Set(data.runs.map(row => row.id));
  const blobs = new Map();
  try {
    for (const { hash, bytes } of media) {
      const blob = Buffer.from(bytes, 'base64');
      if (blobs.has(hash) || blob.toString('base64') !== bytes || blob.length > uploadLimit || sha256(blob) !== hash) {
        throw new Error('Invalid media payload or hash');
      }
      blobs.set(hash, blob);
    }
    for (const row of data.records) {
      const body = parse(schemas[row.kind], JSON.parse(row.data));
      if (revisions.get(`${row.id}:${row.version}`)?.data !== row.data) throw new Error('Missing active record revision');
      const parent = records.get(row.scope_id);
      if (row.kind === 'candidate' && parent?.kind !== 'session') throw new Error('Invalid candidate session');
      const libraryEntry = row.kind === 'artifact' && row.scope_id === null && ['reference', 'technique'].includes(body.type);
      const libraryNote = row.kind === 'artifact' && body.type === 'reference-note' && body.outline &&
        parent && parent.kind === 'artifact' && parent.scope_id === null && JSON.parse(parent.data).type === 'reference';
      if (['artifact', 'suggestion'].includes(row.kind) && !['project', 'candidate', 'session'].includes(parent?.kind) &&
        !libraryEntry && !libraryNote) {
        throw new Error('Invalid workspace record');
      }
      if (['session', 'project', 'memory'].includes(row.kind) && row.scope_id !== null) throw new Error('Invalid workspace scope');
      if (body.candidateId && records.get(body.candidateId)?.kind !== 'candidate') throw new Error('Invalid project provenance');
      if (body.projectId && records.get(body.projectId)?.kind !== 'project') throw new Error('Invalid commissioned project');
      if (body.derivedFromIds?.some(id => records.get(id)?.kind !== 'candidate')) throw new Error('Invalid candidate lineage');
      if (body.runId && !runs.has(body.runId)) throw new Error('Missing model run');
    }
    for (const row of data.record_revisions) {
      const body = parse(schemas[records.get(row.record_id).kind], JSON.parse(row.data));
      for (const id of [body.libraryId, body.technique?.referenceId].filter(Boolean)) {
        const link = records.get(id);
        if (link?.kind !== 'artifact' || link.scope_id !== null || !['reference', 'technique'].includes(JSON.parse(link.data).type)) {
          throw new Error('Missing creative library entry');
        }
      }
      if (body.response && JSON.parse(revisions.get(`${body.response.questionId}:${body.response.questionVersion}`)?.data || '{}').type !== 'question') {
        throw new Error('A questionnaire response is missing its original question revision');
      }
      if (body.question?.branch && !records.has(body.question.branch.questionId)) throw new Error('Missing branch question');
      if (body.searchTask?.resultIds.some(id => !records.has(id))) throw new Error('Missing saved search result');
      if (body.screening && (!revisions.has(`${body.screening.candidateId}:${body.screening.candidateVersion}`) ||
        body.screening.evidenceVersions.some(item => !revisions.has(`${item.id}:${item.version}`)))) {
        throw new Error('An editorial review is missing a record revision');
      }
      const storyIds = body.storyLink ? [body.storyLink.fromId, body.storyLink.toId] : body.runningJoke?.occurrenceIds || [];
      if (storyIds.some(id => !records.has(id))) throw new Error('Missing linked story beat');
      if (body.retrospective && (!revisions.has(`${body.retrospective.publicationId}:${body.retrospective.publicationVersion}`) ||
        body.retrospective.snapshots.some(item => !revisions.has(`${item.id}:${item.version}`)))) {
        throw new Error('Missing reviewed publication or analytics revision');
      }
      const lesson = body.origin || body.lesson;
      if (lesson && (!revisions.has(`${lesson.retrospectiveId}:${lesson.retrospectiveVersion}`) ||
        records.get(lesson.projectId)?.kind !== 'project')) throw new Error('Missing lesson provenance');
      if (body.media) {
        const asset = parse(mediaSchema, body.media);
        const bytes = blobs.get(asset.hash);
        if (!bytes || bytes.length !== asset.size || mediaType(bytes, asset.name) !== asset.mime) {
          throw new Error('Invalid media reference');
        }
      }
      for (const link of body.evidence || []) {
        const source = revisions.get(`${link.sourceId}:${link.sourceVersion}`);
        const sourceData = source ? JSON.parse(source.data) : null;
        if (sourceData?.type !== 'source' || !sourceData.sourceText?.text.includes(link.quote)) {
          throw new Error('Evidence link does not match the source revision');
        }
      }
    }
    for (const row of data.documents) {
      const metadata = JSON.parse(row.metadata);
      if (!metadata || typeof metadata.title !== 'string' || typeof metadata.scope !== 'string') throw new Error('Invalid methodology metadata');
      if (row.active && !documentRevisions.has(`${row.id}:${row.active}`)) throw new Error('Missing active methodology revision');
    }
    for (const row of data.document_revisions) {
      if (!documents.has(row.document_id) || sha256(row.content) !== row.hash) throw new Error('Invalid methodology revision hash');
      validateDocument(row.document_id, row.content);
    }
    for (const row of data.runs) {
      JSON.parse(row.trace);
      if (row.result) JSON.parse(row.result);
    }
  } catch (error) {
    throw new AppError(400, `Backup integrity check failed. ${error.message}`);
  }
  store.transaction(() => {
    if (store.db.prepare('SELECT 1 FROM records LIMIT 1').get()) {
      throw new AppError(409, 'Import requires an empty workspace. Start sys-revise with a separate data directory to restore this backup.');
    }
    store.db.exec('PRAGMA defer_foreign_keys = ON');
    const insertMedia = store.db.prepare('INSERT INTO media_blobs VALUES (?, ?)');
    for (const [hash, bytes] of blobs) insertMedia.run(hash, bytes);
    for (const table of tables) {
      for (const row of data[table]) {
        const entries = Object.entries(row);
        const columns = entries.map(([key]) => key).join(', ');
        const placeholders = entries.map(() => '?').join(', ');
        const conflict = table === 'documents' ? ' ON CONFLICT(id) DO UPDATE SET metadata = excluded.metadata, active = excluded.active'
          : table === 'document_revisions' ? ' ON CONFLICT(document_id, hash) DO NOTHING' : '';
        store.db.prepare(`INSERT INTO ${table} (${columns}) VALUES (${placeholders})${conflict}`)
          .run(...entries.map(([, value]) => value));
      }
    }
    store.db.exec("UPDATE runs SET status = 'cancelled' WHERE status = 'running'");
  });
  return { records: data.records.length, documents: data.documents.length, media: blobs.size };
}
