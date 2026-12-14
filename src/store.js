import { createHash, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { AppError, parse, schemas } from './domain.js';
import { queueSearch } from './inquiry.js';
import { publishScreening } from './editorial.js';
import { proposeLesson } from './retrospectives.js';

export const sha256 = value => createHash('sha256').update(value).digest('hex');
export const now = () => new Date().toISOString();

function readRecord(row) {
  if (!row) return null;
  return {
    id: row.id, kind: row.kind, scopeId: row.scope_id, ...JSON.parse(row.data),
    version: row.version, createdAt: row.created_at, updatedAt: row.updated_at
  };
}

export class Store {
  constructor(path) {
    this.db = new DatabaseSync(path);
    this.db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
    const version = this.db.prepare('PRAGMA user_version').get().user_version;
    if (version > 2) throw new Error('This database was created by a newer version of Faust Pixel.');
    if (version === 0) this.transaction(() => this.db.exec(`
      CREATE TABLE records (
        id TEXT PRIMARY KEY, kind TEXT NOT NULL, scope_id TEXT REFERENCES records(id),
        data TEXT NOT NULL CHECK(json_valid(data)), version INTEGER NOT NULL,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE INDEX record_scope ON records(scope_id, kind);
      CREATE TABLE record_revisions (
        record_id TEXT NOT NULL REFERENCES records(id), version INTEGER NOT NULL,
        data TEXT NOT NULL CHECK(json_valid(data)), created_at TEXT NOT NULL,
        PRIMARY KEY(record_id, version)
      );
      CREATE TABLE documents (
        id TEXT PRIMARY KEY, metadata TEXT NOT NULL CHECK(json_valid(metadata)), active TEXT,
        FOREIGN KEY(id, active) REFERENCES document_revisions(document_id, hash)
      );
      CREATE TABLE document_revisions (
        document_id TEXT NOT NULL REFERENCES documents(id), hash TEXT NOT NULL,
        content TEXT NOT NULL, provenance TEXT NOT NULL, created_at TEXT NOT NULL,
        PRIMARY KEY(document_id, hash)
      );
      CREATE TABLE runs (
        id TEXT PRIMARY KEY, scope_id TEXT NOT NULL REFERENCES records(id), operation TEXT NOT NULL,
        trace TEXT NOT NULL CHECK(json_valid(trace)), status TEXT NOT NULL, created_at TEXT NOT NULL,
        result TEXT CHECK(result IS NULL OR json_valid(result))
      );
      PRAGMA user_version = 1;
    `));
    if (version < 2) this.transaction(() => this.db.exec(`
      CREATE TABLE media_blobs (hash TEXT PRIMARY KEY, bytes BLOB NOT NULL);
      PRAGMA user_version = 2;
    `));
  }

  transaction(callback) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const value = callback();
      this.db.exec('COMMIT');
      return value;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  get(id) {
    const row = this.db.prepare('SELECT * FROM records WHERE id = ?').get(id);
    const record = readRecord(row);
    if (!record) throw new AppError(404, 'Record not found.');
    return record;
  }

  list(kind, scopeId) {
    if (scopeId !== undefined) {
      return this.db.prepare('SELECT * FROM records WHERE kind = ? AND scope_id = ? ORDER BY created_at DESC')
        .all(kind, scopeId).map(readRecord);
    }
    return this.db.prepare('SELECT * FROM records WHERE kind = ? ORDER BY created_at DESC').all(kind).map(readRecord);
  }

  researchQueue() {
    return this.db.prepare(`
      SELECT * FROM records WHERE kind = 'artifact' AND json_extract(data, '$.type') = 'search-task'
      AND json_extract(data, '$.searchTask.state') != 'closed' ORDER BY updated_at DESC LIMIT 80
    `).all().map(readRecord);
  }

  create(kind, scopeId, input) {
    const id = randomUUID();
    const data = parse(schemas[kind], input);
    const date = now();
    const serialized = JSON.stringify(data);
    this.db.prepare('INSERT INTO records VALUES (?, ?, ?, ?, 1, ?, ?)').run(id, kind, scopeId ?? null, serialized, date, date);
    this.db.prepare('INSERT INTO record_revisions VALUES (?, 1, ?, ?)').run(id, serialized, date);
    return this.get(id);
  }

  update(id, input, expectedVersion) {
    const current = this.get(id);
    if (expectedVersion !== current.version) throw new AppError(409, 'This record has a newer version. Reload before saving.');
    const data = parse(schemas[current.kind], { ...current, ...input });
    const date = now();
    const version = current.version + 1;
    const serialized = JSON.stringify(data);
    this.db.prepare('UPDATE records SET data = ?, version = ?, updated_at = ? WHERE id = ?')
      .run(serialized, version, date, id);
    this.db.prepare('INSERT INTO record_revisions VALUES (?, ?, ?, ?)').run(id, version, serialized, date);
    return this.get(id);
  }

  history(id) {
    this.get(id);
    return this.db.prepare('SELECT version, data, created_at AS createdAt FROM record_revisions WHERE record_id = ? ORDER BY version DESC')
      .all(id).map(row => ({ ...row, data: JSON.parse(row.data) }));
  }

  revision(id, version) {
    const row = this.db.prepare('SELECT data FROM record_revisions WHERE record_id = ? AND version = ?')
      .get(id, version);
    if (!row) throw new AppError(404, 'Record revision not found.');
    return JSON.parse(row.data);
  }

  artifacts(scope) {
    const ids = [scope.id];
    const origin = scope.kind === 'candidate' ? scope :
      (scope.kind === 'project' && scope.candidateId ? this.get(scope.candidateId) : null);
    if (origin) {
      const seen = new Set();
      const pending = [origin];
      while (pending.length) {
        const candidate = pending.pop();
        if (seen.has(candidate.id)) continue;
        seen.add(candidate.id);
        ids.push(candidate.id, candidate.scopeId);
        for (const id of candidate.derivedFromIds || []) pending.push(this.get(id));
      }
    }
    return [...new Set(ids)].flatMap(id => this.list('artifact', id));
  }

  deriveCandidate(ids, { title, premise }) {
    return this.transaction(() => {
      const parents = ids.map(id => this.get(id));
      if (parents.some(record => record.kind !== 'candidate')) throw new AppError(400, 'Select saved ideas.');
      const [first] = parents;
      const sourceIds = [...new Set(parents.flatMap(record => record.sourceIds))].slice(0, 20);
      return this.create('candidate', first.scopeId, {
        title, premise, primaryPillar: first.primaryPillar, secondaryPillars: first.secondaryPillars,
        sourceIds, evidenceStatus: sourceIds.length ? 'has source leads' : 'unverified',
        derivedFromIds: ids, relatedCandidateIds: ids,
        discoveryMethod: ids.length === 1 ? 'Branch from saved candidate' : 'Merge saved candidates'
      });
    });
  }

  commission(id) {
    return this.transaction(() => {
      const candidate = this.get(id);
      if (candidate.kind !== 'candidate') throw new AppError(400, 'Choose a candidate to commission.');
      if (candidate.projectId) return this.get(candidate.projectId);
      const session = this.get(candidate.scopeId);
      const project = this.create('project', null, {
        title: candidate.title, premise: candidate.premise, primaryPillar: candidate.primaryPillar,
        secondaryPillars: candidate.secondaryPillars, mode: session.mode, candidateId: id
      });
      this.update(id, { status: 'commissioned', projectId: project.id }, candidate.version);
      return project;
    });
  }

  decide(id, { status, body, reason, applyToScript }) {
    return this.transaction(() => {
      const suggestion = this.get(id);
      if (suggestion.kind !== 'suggestion' || suggestion.status !== 'proposed') {
        throw new AppError(409, 'This suggestion has already been reviewed.');
      }
      let accepted = null;
      if (status === 'accepted' && applyToScript) {
        const patch = suggestion.scriptPatch;
        if (!patch) throw new AppError(400, 'This suggestion has no selected script passage.');
        const script = this.get(patch.artifactId);
        if (script.type !== 'script' || script.scopeId !== suggestion.scopeId || script.version !== patch.version ||
          script.body.slice(patch.start, patch.end) !== patch.original) {
          throw new AppError(409, 'The script changed after this suggestion. Save it as a separate record or review the new passage.');
        }
        const replacement = body ?? suggestion.body;
        accepted = this.update(script.id, {
          body: script.body.slice(0, patch.start) + replacement + script.body.slice(patch.end)
        }, script.version);
      } else if (status === 'accepted' && suggestion.type === 'candidate-review' && suggestion.screening) {
        accepted = publishScreening(this, this.get(suggestion.scopeId), {
          ...suggestion.screening, version: suggestion.screening.candidateVersion, reason: body ?? suggestion.body
        }, suggestion);
      } else if (status === 'accepted' && suggestion.type === 'memory-lesson' && suggestion.lesson) {
        const review = this.get(suggestion.lesson.retrospectiveId);
        if (review.scopeId !== suggestion.scopeId || review.version !== suggestion.lesson.retrospectiveVersion) {
          throw new AppError(409, 'The publication review changed. Revisit the proposed lesson before saving it.');
        }
        accepted = proposeLesson(this, review, {
          title: suggestion.title, body: body ?? suggestion.body, pillar: this.get(review.scopeId).primaryPillar
        }, suggestion.runId);
      } else if (status === 'accepted' && suggestion.type === 'search-task' && suggestion.search) {
        accepted = queueSearch(this, this.get(suggestion.scopeId), { ...suggestion.search, notes: body ?? suggestion.body });
      } else if (status === 'accepted') accepted = this.create('artifact', suggestion.scopeId, {
        title: suggestion.title, type: suggestion.type, body: body ?? suggestion.body,
        relatedIds: [id], status: 'unverified',
        ...(suggestion.type === 'question' && suggestion.question ? { question: suggestion.question } : {})
      });
      if (reason) this.create('artifact', suggestion.scopeId, {
        title: `${status === 'accepted' ? 'Accepted' : 'Rejected'}: ${suggestion.title}`.slice(0, 300),
        type: 'feedback', body: reason, relatedIds: [id]
      });
      return this.update(id, { status, reason, acceptedArtifactId: accepted?.id }, suggestion.version);
    });
  }

  register(id, metadata, file) {
    this.db.prepare('INSERT INTO documents (id, metadata) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET metadata = excluded.metadata')
      .run(id, JSON.stringify(metadata));
    if (file && !this.document(id).activeHash) {
      this.saveDocument(id, file.content, file.provenance, null);
    }
  }

  document(id) {
    const row = this.db.prepare(`
      SELECT d.id, d.metadata, d.active, r.content FROM documents d
      LEFT JOIN document_revisions r ON r.document_id = d.id AND r.hash = d.active WHERE id = ?
    `).get(id);
    if (!row) throw new AppError(404, 'Methodology document not registered.');
    return { id, ...JSON.parse(row.metadata), activeHash: row.active, content: row.content };
  }

  documents() {
    return this.db.prepare('SELECT id FROM documents ORDER BY id').all().map(({ id }) => this.document(id));
  }

  documentHistory(id) {
    this.document(id);
    return this.db.prepare(`
      SELECT hash, provenance, created_at AS createdAt FROM document_revisions WHERE document_id = ?
      ORDER BY rowid DESC
    `).all(id);
  }

  documentRevision(id, hash) {
    this.document(id);
    const revision = this.db.prepare(`
      SELECT hash, content, provenance, created_at AS createdAt FROM document_revisions
      WHERE document_id = ? AND hash = ?
    `).get(id, hash);
    if (!revision) throw new AppError(404, 'Revision not found.');
    return revision;
  }

  saveDocument(id, content, provenance, expectedHash) {
    const current = this.document(id);
    if (current.activeHash !== expectedHash) throw new AppError(409, 'This methodology has a newer revision.');
    const hash = sha256(content);
    this.db.prepare('INSERT OR IGNORE INTO document_revisions VALUES (?, ?, ?, ?, ?)')
      .run(id, hash, content, provenance, now());
    this.db.prepare('UPDATE documents SET active = ? WHERE id = ?').run(hash, id);
    return this.document(id);
  }

  rollback(id, hash, expectedHash) {
    const current = this.document(id);
    if (current.activeHash !== expectedHash) throw new AppError(409, 'This methodology has a newer revision.');
    const row = this.db.prepare('SELECT hash FROM document_revisions WHERE document_id = ? AND hash = ?')
      .get(id, hash);
    if (!row) throw new AppError(404, 'Revision not found.');
    this.db.prepare('UPDATE documents SET active = ? WHERE id = ?').run(hash, id);
    return this.document(id);
  }

  beginRun(scopeId, operation, trace) {
    const id = randomUUID();
    this.db.prepare('INSERT INTO runs VALUES (?, ?, ?, ?, ?, ?, NULL)')
      .run(id, scopeId, operation, JSON.stringify(trace), 'running', now());
    return id;
  }

  finishRun(id, status, result) {
    this.db.prepare('UPDATE runs SET status = ?, result = ? WHERE id = ?')
      .run(status, JSON.stringify(result), id);
  }

  runs(scopeId) {
    return this.db.prepare('SELECT id, operation, trace, status, created_at AS createdAt, result FROM runs WHERE scope_id = ? ORDER BY created_at DESC')
      .all(scopeId).map(row => ({ ...row, trace: JSON.parse(row.trace), result: JSON.parse(row.result) }));
  }

  sourceRun(scope) {
    const candidate = scope.kind === 'candidate' ? scope :
      (scope.kind === 'project' && scope.candidateId ? this.get(scope.candidateId) : null);
    if (!candidate?.runId) return null;
    return this.runs(candidate.scopeId).find(run => run.id === candidate.runId) || null;
  }
}
