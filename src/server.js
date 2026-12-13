import { createServer } from 'node:http';
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { exportBackup, importBackup } from './backup.js';
import { preview, runCreative } from './creative.js';
import {
  AppError, artifactTypes, candidateStates, identifier, operations, parse, pillars, prose,
  recordInput, runRequest, schemas, stages, title
} from './domain.js';
import { describeDocument, initializeMethodology, validateDocument } from './methodology.js';
import { modelProvider, searchCompetition, searchPublications } from './providers.js';
import { Store } from './store.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const staticFiles = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8']
};
const version = z.number().int().positive();
const draftPatch = z.record(z.string(), z.unknown());
const hash = z.string().regex(/^[a-f\d]{64}$/).nullable();

function json(res, value, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(value));
}

async function readJson(req, limit = 2_000_000) {
  if (!req.headers['content-type']?.endsWith('json') &&
    !req.headers['content-type']?.startsWith('application/json;')) {
    throw new AppError(415, 'Send an application/json request.');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new AppError(413, 'This request exceeds the size limit.');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new AppError(400, 'Invalid JSON request.');
  }
}

const workspaceTypes = ['session', 'candidate', 'project'];

function createRecord(store, input) {
  const { kind, scopeId, data } = parse(recordInput, input);
  const body = parse(schemas[kind], data);
  if (scopeId) {
    const scope = store.get(scopeId);
    if ((kind === 'candidate' && scope.kind !== 'session') ||
      (kind === 'artifact' && !workspaceTypes.includes(scope.kind)) ||
      !['artifact', 'candidate'].includes(kind)) {
      throw new AppError(400, 'Choose a valid parent workspace for this record.');
    }
  } else if (['artifact', 'candidate'].includes(kind)) {
    throw new AppError(400, 'Choose a parent workspace.');
  }
  if (kind === 'project') delete body.candidateId;
  if (kind === 'candidate') {
    delete body.projectId;
    delete body.runId;
    delete body.derivedFromIds;
    if (body.status === 'commissioned') throw new AppError(400, 'Commission a saved candidate through its project action.');
  }
  return store.transaction(() => store.create(kind, scopeId, body));
}

function patchRecord(store, id, body) {
  const input = parse(z.object({ version, changes: draftPatch }), body);
  return store.transaction(() => {
    const record = store.get(id);
    if (record.kind === 'suggestion') throw new AppError(400, 'Use suggestion review.');
    const { candidateId, projectId, runId, derivedFromIds, ...changes } = input.changes;
    if (record.kind === 'candidate' && ((record.projectId && changes.status && changes.status !== 'commissioned') ||
      (!record.projectId && changes.status === 'commissioned'))) {
      throw new AppError(400, 'Use the commission action to link a candidate and project.');
    }
    return store.update(id, changes, input.version);
  });
}

function scopeData(store, id) {
  const record = store.get(id);
  if (!workspaceTypes.includes(record.kind)) throw new AppError(400, 'This record is not a workspace.');
  return {
    record, artifacts: store.artifacts(record), candidates: record.kind === 'session' ? store.list('candidate', id) : [],
    suggestions: store.list('suggestion', id), runs: store.runs(id), sourceRun: store.sourceRun(record)
  };
}

function assertLocalOrigin(req) {
  if (!/^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(req.headers.host || '')) {
    throw new AppError(403, 'Open Faust Pixel using its local address.');
  }
  if ((req.headers.origin && req.headers.origin !== `http://${req.headers.host}`) ||
    req.headers['sec-fetch-site'] === 'cross-site') {
    throw new AppError(403, 'Cross-origin requests are disabled.');
  }
}

export function createApplication({ dataPath, database = 'faust-pixel.sqlite', env = process.env,
  provider = modelProvider(env), research = searchPublications, sourceRoot = root } = {}) {
  const directory = resolve(dataPath || env.FAUST_PIXEL_DATA || resolve(root, 'data'));
  if (database !== ':memory:') mkdirSync(directory, { recursive: true, mode: 0o700 });
  const store = new Store(database === ':memory:' ? database : resolve(directory, database));
  initializeMethodology(store, sourceRoot, env);

  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    const cancel = new AbortController();
    res.once('close', () => {
      if (!res.writableEnded) cancel.abort();
    });
    try {
      assertLocalOrigin(req);
      const { pathname: path } = new URL(req.url, 'http://localhost');
      const method = req.method;
      if (method === 'GET' && Object.hasOwn(staticFiles, path)) {
        const [file, type] = staticFiles[path];
        res.writeHead(200, { 'Content-Type': type });
        return res.end(readFileSync(resolve(root, 'public', file)));
      }
      if (method === 'GET' && path === '/api/workspace') {
        return json(res, {
          pillars, operations: Object.keys(operations), stages, artifactTypes, candidateStates,
          configuredModel: provider?.model || null, competitionSearch: Boolean(env.YOUTUBE_API_KEY),
          sessions: store.list('session'),
          projects: store.list('project'), candidates: store.list('candidate'), memory: store.list('memory')
        });
      }
      if (method === 'POST' && path === '/api/records') return json(res, createRecord(store, await readJson(req)), 201);
      if (method === 'POST' && path === '/api/candidates/derive') {
        const { ids, ...body } = parse(z.object({
          ids: z.array(identifier).min(1).max(4).refine(items => new Set(items).size === items.length),
          title, premise: prose.trim().min(1)
        }), await readJson(req));
        return json(res, store.deriveCandidate(ids, body), 201);
      }
      const match = path.match(/^\/api\/(scope|records|commission|review)\/([a-f\d-]+)(\/history|\/restore)?$/i);
      if (match) {
        const [, resource, rawId, action] = match;
        const id = parse(identifier, rawId);
        if (method === 'GET' && resource === 'scope') return json(res, scopeData(store, id));
        if (method === 'GET' && resource === 'records' && action === '/history') return json(res, store.history(id));
        if (method === 'PATCH' && resource === 'records' && !action) return json(res, patchRecord(store, id, await readJson(req)));
        if (method === 'POST' && resource === 'records' && action === '/restore') {
          const body = parse(z.object({ version, revision: version }), await readJson(req));
          const row = store.history(id).find(row => row.version === body.revision);
          if (!row) throw new AppError(404, 'Record revision not found.');
          return json(res, patchRecord(store, id, { version: body.version, changes: row.data }));
        }
        if (method === 'POST' && resource === 'commission') return json(res, store.commission(id), 201);
        if (method === 'POST' && resource === 'review') {
          const body = parse(z.object({
            status: z.enum(['accepted', 'rejected']), body: prose.optional(), reason: prose.optional()
          }), await readJson(req));
          return json(res, store.decide(id, body));
        }
      }
      if (method === 'POST' && ['/api/ai', '/api/ai/preview'].includes(path)) {
        const input = parse(runRequest, await readJson(req));
        return json(res, path.endsWith('/preview') ? preview(store, input) :
          await runCreative(store, provider, input, cancel.signal));
      }
      if (method === 'POST' && path === '/api/research') {
        const { query, provider } = parse(z.object({
          query: title, provider: z.enum(['crossref', 'youtube']).default('crossref')
        }), await readJson(req));
        if (provider === 'youtube') {
          return json(res, await searchCompetition(query, { key: env.YOUTUBE_API_KEY, signal: cancel.signal }));
        }
        return json(res, await research(query, { signal: cancel.signal }));
      }
      if (method === 'GET' && path === '/api/methodology') {
        return json(res, store.documents().map(({ content, ...meta }) => meta));
      }
      const revision = path.match(/^\/api\/methodology\/([a-z][a-z0-9.-]*)\/revisions\/([a-f0-9]{64})$/);
      if (method === 'GET' && revision) {
        return json(res, store.documentRevision(revision[1], revision[2]));
      }
      const document = path.match(/^\/api\/methodology\/([a-z.-]+[a-z0-9.-]*)$/);
      if (document) {
        const [, id] = document;
        if (method === 'GET') {
          return json(res, { ...describeDocument(store.document(id)), history: store.documentHistory(id) });
        }
        if (method === 'PUT') {
          const body = parse(z.object({ content: prose, expectedHash: hash }), await readJson(req));
          validateDocument(id, body.content);
          return json(res, store.transaction(() => store.saveDocument(id, body.content, 'Creator-approved edit', body.expectedHash)));
        }
        if (method === 'POST') {
          const body = parse(z.object({ hash: hash.unwrap(), expectedHash: hash }), await readJson(req));
          return json(res, store.transaction(() => store.rollback(id, body.hash, body.expectedHash)));
        }
      }
      if (method === 'GET' && path === '/api/backup') {
        res.setHeader('Content-Disposition', 'attachment; filename="faust-pixel-backup.json"');
        return json(res, exportBackup(store));
      }
      if (method === 'POST' && path === '/api/backup') return json(res, importBackup(store, await readJson(req, 50_000_000)));
      throw new AppError(404, 'Page not found.');
    } catch (error) {
      if (res.destroyed) return;
      if (!(error instanceof AppError)) console.error(error.name, error.code || '');
      return json(res, { error: error instanceof AppError ? error.message : 'Unable to complete this request.' },
        error instanceof AppError ? error.status : 500);
    }
  });
  server.on('close', () => store.db.close());
  return { server, store };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3000);
  const { server } = createApplication();
  server.listen(port, '127.0.0.1', () => console.log(`Faust Pixel is open at http://127.0.0.1:${port}`));
}
