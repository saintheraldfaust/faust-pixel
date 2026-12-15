import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { workspaceSetting } from './workspace-config.js';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { backup as sqliteBackup } from 'node:sqlite';
import { pipeline } from 'node:stream/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { fetchYouTubeAnalytics, importAnalytics, saveAnalytics } from './analytics.js';
import { exportBackup, importBackup } from './backup.js';
import { preview, runCreative } from './creative.js';
import {
  AppError, artifactTypes, candidateStates, identifier, operations, parse, pillars, prose,
  recordInput, runRequest, schemas, stages, title
} from './domain.js';
import { describeDocument, initializeMethodology, validateDocument } from './methodology.js';
import { fetchArxivText, linkEvidence, saveSourceText } from './evidence.js';
import { publishScreening } from './editorial.js';
import { screeningEvidenceTypes, screeningStatuses } from './editorial-schema.js';
import { answerQuestion, assignQuestionBranch, executeSearch, queueSearch } from './inquiry.js';
import { answerStates, branchOperators, questionTypes } from './inquiry-schema.js';
import { library, reuseMedia, serveMedia, uploadMedia } from './media.js';
import { modelProvider, providerType, searchCompetition, searchPublications } from './providers.js';
import { outlineKinds, referenceAccess, referenceFormats, techniqueOperations } from './reference-schema.js';
import { attachLibraryEntry, canUseLibraryEntry, getEntry, getReferenceNotes, referenceShelf, saveLibraryEntry, saveReferenceNote } from './references.js';
import { techniqueCatalogue } from './techniques.js';
import { Store } from './store.js';
import { proposeLesson, reviewEvidence, saveRetrospective } from './retrospectives.js';
import { retrospectiveTopics } from './retrospective-schema.js';
import { isStoryNode } from './story-analysis.js';
import { storyRoles, storyLinkKinds } from './story-schema.js';
import {
  analyticsMetrics, analyticsSchema, backupLimit, evidenceRelations, sourceTextLimit, uploadLimit
} from './studio-schema.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const staticFiles = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/ui.js': ['ui.js', 'text/javascript; charset=utf-8'],
  '/studio.js': ['studio.js', 'text/javascript; charset=utf-8'],
  '/context-records.js': ['../src/context-records.js', 'text/javascript; charset=utf-8'],
  '/questionnaire.js': ['../src/questionnaire.js', 'text/javascript; charset=utf-8'],
  '/inquiry.js': ['inquiry.js', 'text/javascript; charset=utf-8'],
  '/editorial.js': ['editorial.js', 'text/javascript; charset=utf-8'],
  '/references.js': ['references.js', 'text/javascript; charset=utf-8'],
  '/story.js': ['story.js', 'text/javascript; charset=utf-8'],
  '/retrospective.js': ['retrospective.js', 'text/javascript; charset=utf-8'],
  '/help.js': ['help.js', 'text/javascript; charset=utf-8'],
  '/story-analysis.js': ['../src/story-analysis.js', 'text/javascript; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8']
};
const version = z.number().int().positive();
const draftPatch = z.record(z.string(), z.unknown());
const hash = z.string().regex(/^[a-f\d]{64}$/).nullable();

function json(res, value, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(value));
}

async function downloadDatabase(store, res) {
  const directory = await mkdtemp(resolve(tmpdir(), 'sys-revise-backup-'));
  const file = resolve(directory, 'sys-revise.sqlite');
  try {
    await sqliteBackup(store.db, file);
    const { size } = await stat(file);
    res.writeHead(200, {
      'Content-Type': 'application/vnd.sqlite3',
      'Content-Length': size,
      'Content-Disposition': 'attachment; filename="sys-revise.sqlite"'
    });
    await pipeline(createReadStream(file), res);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

async function readBytes(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) throw new AppError(413, 'This request exceeds the size limit.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function readJson(req, limit = 2_000_000) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) {
    throw new AppError(415, 'Send an application/json request.');
  }
  const bytes = await readBytes(req, limit);
  try {
    return JSON.parse(bytes.toString('utf8'));
  } catch {
    throw new AppError(400, 'Invalid JSON request.');
  }
}

const workspaceTypes = ['session', 'candidate', 'project'];

function validateArtifactLinks(store, scopeId, artifact) {
  const { production, publication, analytics, story, storyLink, runningJoke } = artifact;
  if (!production && !publication && !analytics && !story && !storyLink && !runningJoke &&
    !['story-link', 'running-joke'].includes(artifact.type)) return;
  const refs = store.artifacts(store.get(scopeId));
  const has = (id, type) => refs.some(record => record.id === id && record.type === type);
  if (production?.sceneId && !has(production.sceneId, 'script')) throw new AppError(400, 'Choose a script scene from this workspace.');
  if (production?.assetId && !has(production.assetId, 'asset')) throw new AppError(400, 'Choose an asset from this workspace.');
  if (publication?.thumbnailId && !has(publication.thumbnailId, 'asset')) throw new AppError(400, 'Choose a thumbnail asset from this workspace.');
  if (analytics && !has(analytics.publicationId, 'publication')) throw new AppError(400, 'Choose a publication from this workspace.');
  if (story && !isStoryNode(artifact)) throw new AppError(400, 'Beat details belong to comedy or narrative records.');
  if (story?.scriptId && !has(story.scriptId, 'script')) throw new AppError(400, 'Choose a script section from this workspace.');
  if (artifact.type === 'story-link' && !storyLink || artifact.type === 'running-joke' && !runningJoke) {
    throw new AppError(400, 'Add the details for this story record.');
  }
  if (storyLink && artifact.type !== 'story-link' || runningJoke && artifact.type !== 'running-joke') {
    throw new AppError(400, 'Use the matching story record type.');
  }
  const nodeIds = new Set(refs.filter(isStoryNode).map(item => item.id));
  if (storyLink && [storyLink.fromId, storyLink.toId].some(id => !nodeIds.has(id)) ||
    runningJoke?.occurrenceIds.some(id => !nodeIds.has(id))) {
    throw new AppError(400, 'Choose comedy or narrative beats from this workspace.');
  }
}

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
  if (kind === 'memory') delete body.origin;
  if (kind === 'candidate') {
    delete body.projectId;
    delete body.runId;
    delete body.derivedFromIds;
    if (body.status === 'commissioned') throw new AppError(400, 'Commission a saved candidate through its project action.');
  }
  if (kind === 'artifact') {
    delete body.media;
    delete body.sourceText;
    delete body.evidence;
    delete body.response;
    delete body.screening;
    delete body.retrospective;
    delete body.libraryId;
    delete body.outline;
    if (body.type === 'reference-note') throw new AppError(400, 'Add an outline observation from a library reference.');
    if (body.type === 'search-task') throw new AppError(400, 'Use the saved search action to add a search.');
    delete body.searchTask;
    if (body.type === 'question') assignQuestionBranch(store, scopeId, body.question?.branch);
    validateArtifactLinks(store, scopeId, body);
  }
  return store.transaction(() => store.create(kind, scopeId, body));
}

function patchRecord(store, id, body, restore = false) {
  const input = parse(z.object({ version, changes: draftPatch }), body);
  return store.transaction(() => {
    const record = store.get(id);
    if (record.kind === 'suggestion') throw new AppError(400, 'Use suggestion review.');
    const { candidateId, projectId, runId, derivedFromIds, ...changes } = input.changes;
    if (record.kind === 'memory') delete changes.origin;
    if (record.kind === 'candidate' && ((record.projectId && changes.status && changes.status !== 'commissioned') ||
      (!record.projectId && changes.status === 'commissioned'))) {
      throw new AppError(400, 'Use the commission action to link a candidate and project.');
    }
    if (record.kind === 'artifact') {
      if (!restore && changes.type && changes.type !== record.type &&
        (['question', 'search-task', 'reference-note'].some(type => [changes.type, record.type].includes(type)) ||
          record.response || record.libraryId || record.scopeId === null)) {
        throw new AppError(400, 'This record type is fixed.');
      }
      if (restore) {
        changes.sourceText = input.changes.sourceText;
        changes.evidence = input.changes.evidence;
      } else {
        delete changes.sourceText;
        delete changes.evidence;
        delete changes.media;
        delete changes.response;
        delete changes.searchTask;
        delete changes.screening;
        delete changes.libraryId;
        delete changes.retrospective;
      }
      if (record.type === 'question') assignQuestionBranch(store, record.scopeId, changes.question?.branch, id);
      if (changes.technique?.referenceId && getEntry(store, changes.technique.referenceId).type !== 'reference') {
        throw new AppError(400, 'Link the technique to a saved reference.');
      }
      validateArtifactLinks(store, record.scopeId, parse(schemas.artifact, { ...record, ...changes }));
    }
    return store.update(id, changes, input.version);
  });
}

function scopeData(store, id) {
  const record = store.get(id);
  if (!workspaceTypes.includes(record.kind)) throw new AppError(400, 'This record is not a workspace.');
  return {
    record, artifacts: store.artifacts(record).map(({ sourceText, ...artifact }) => ({
      ...artifact, includeInAI: artifact.includeInAI && canUseLibraryEntry(store, artifact),
      textAccess: sourceText ? { provenance: sourceText.provenance, url: sourceText.url, retrievedAt: sourceText.retrievedAt } : null
    })), candidates: record.kind === 'session' ? store.list('candidate', id) : [],
    suggestions: store.list('suggestion', id), runs: store.runs(id), sourceRun: store.sourceRun(record),
    techniques: referenceShelf(store).filter(item => item.type === 'technique').map(({ id, title, technique }) =>
      ({ id, title, operations: technique?.operations || [] })),
    starterTechniques: techniqueCatalogue.map(({ title, operations }, index) => ({ title, operations, index })),
    retrospectives: record.kind === 'project' ? store.list('artifact', id)
      .filter(item => item.type === 'retrospective' && item.retrospective).map(item => reviewEvidence(store, item)) : []
  };
}

function assertLocalOrigin(req) {
  if (!/^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(req.headers.host || '')) {
    throw new AppError(403, 'Open sys-revise using its local address.');
  }
  if ((req.headers.origin && req.headers.origin !== `http://${req.headers.host}`) ||
    req.headers['sec-fetch-site'] === 'cross-site') {
    throw new AppError(403, 'Cross-origin requests are disabled.');
  }
}

export function createApplication({ dataPath, database, env = process.env,
  provider = modelProvider(env), research = searchPublications, arxiv = fetchArxivText,
  competitorSearch = searchCompetition, youtubeAnalytics = fetchYouTubeAnalytics, sourceRoot = root } = {}) {
  const directory = resolve(dataPath || workspaceSetting(env, 'DATA') || resolve(root, 'data'));
  if (!database) {
    const current = resolve(directory, 'sys-revise.sqlite');
    const legacy = resolve(directory, 'faust-pixel.sqlite');
    database = !existsSync(current) && existsSync(legacy) ? legacy : current;
  }
  if (database !== ':memory:') mkdirSync(directory, { recursive: true, mode: 0o700 });
  const store = new Store(database === ':memory:' ? database : resolve(directory, database));
  initializeMethodology(store, sourceRoot, env);
  const activeSearches = new Set();
  const search = ({ query, provider }, signal) => provider === 'youtube'
    ? competitorSearch(query, { key: env.YOUTUBE_API_KEY, signal }) : research(query, { signal });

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
      const { pathname: path, searchParams } = new URL(req.url, 'http://localhost');
      const method = req.method;
      if (method === 'GET' && Object.hasOwn(staticFiles, path)) {
        const [file, type] = staticFiles[path];
        res.writeHead(200, { 'Content-Type': type });
        return res.end(readFileSync(resolve(root, 'public', file)));
      }
      if (method === 'GET' && path === '/api/workspace') {
        return json(res, {
          pillars, operations: Object.keys(operations), stages, artifactTypes, candidateStates,
          analyticsMetrics, evidenceRelations, answerStates, branchOperators, questionTypes, screeningEvidenceTypes, screeningStatuses,
          outlineKinds, referenceAccess, referenceFormats, techniqueOperations, storyRoles, storyLinkKinds, retrospectiveTopics,
          youtubeAnalytics: Boolean(env.YOUTUBE_ANALYTICS_ACCESS_TOKEN),
          configuredModel: provider?.model || null, aiProvider: provider?.kind || providerType(env),
          providerLabel: provider?.label || null, competitionSearch: Boolean(env.YOUTUBE_API_KEY),
          sessions: store.list('session'),
          projects: store.list('project'), candidates: store.list('candidate'), memory: store.list('memory'),
          researchQueue: store.researchQueue()
        });
      }
      if (method === 'POST' && path === '/api/records') return json(res, createRecord(store, await readJson(req)), 201);
      const retrospective = path.match(/^\/api\/retrospectives\/([a-f0-9-]+)(\/lesson)?$/);
      if (method === 'POST' && retrospective) {
        const record = store.get(parse(identifier, retrospective[1]));
        const input = await readJson(req);
        return json(res, retrospective[2] ? store.transaction(() => proposeLesson(store, record, input)) :
          saveRetrospective(store, record, input), 201);
      }
      if (path === '/api/library') {
        if (method === 'GET') return json(res, { entries: referenceShelf(store), catalogue: techniqueCatalogue });
        if (method === 'POST') return json(res, saveLibraryEntry(store, await readJson(req)), 201);
      }
      const reference = path.match(/^\/api\/library\/([a-f0-9-]+)(\/notes|\/attach)?$/);
      if (reference) {
        const entry = getEntry(store, parse(identifier, reference[1]));
        if (method === 'GET' && !reference[2]) return json(res, { entry, notes: getReferenceNotes(store, entry) });
        if (method === 'POST' && reference[2] === '/notes') {
          return json(res, saveReferenceNote(store, entry, await readJson(req)), 201);
        }
        if (method === 'POST' && reference[2] === '/attach') {
          return json(res, attachLibraryEntry(store, entry, await readJson(req)), 201);
        }
      }
      const screen = path.match(/^\/api\/screening\/([a-f0-9-]+)$/);
      if (method === 'POST' && screen) {
        const id = parse(identifier, screen[1]);
        const input = await readJson(req);
        return json(res, store.transaction(() => publishScreening(store, store.get(id), input)), 201);
      }
      const inquiry = path.match(/^\/api\/(questionnaire|search-queue)\/([a-f0-9-]+)$/);
      if (method === 'POST' && inquiry) {
        const scope = store.get(parse(identifier, inquiry[2]));
        if (!workspaceTypes.includes(scope.kind)) throw new AppError(400, 'Choose a project, candidate or session.');
        const body = await readJson(req);
        return json(res, inquiry[1] === 'questionnaire' ? answerQuestion(store, scope, body) :
          store.transaction(() => queueSearch(store, scope, body)), 201);
      }
      const savedSearch = path.match(/^\/api\/search-task\/([a-f0-9-]+)\/(run|state)$/);
      if (method === 'POST' && savedSearch) {
        const task = store.get(parse(identifier, savedSearch[1]));
        if (task.type !== 'search-task' || !task.searchTask) throw new AppError(404, 'Saved search not found.');
        const body = parse(z.object({ version, state: z.enum(['queued', 'closed']).optional() }), await readJson(req));
        if (task.version !== body.version) throw new AppError(409, 'This search has a newer revision.');
        if (activeSearches.has(task.id)) throw new AppError(409, 'This search is already running.');
        if (savedSearch[2] === 'state') {
          if (!body.state) throw new AppError(400, 'Choose a search state.');
          return json(res, store.transaction(() => store.update(task.id, {
            searchTask: { ...task.searchTask, state: body.state }
          }, body.version)));
        }
        activeSearches.add(task.id);
        try {
          return json(res, await executeSearch(store, task, search, cancel.signal));
        } finally {
          activeSearches.delete(task.id);
        }
      }
      if (method === 'GET' && path === '/api/media') return json(res, library(store));
      const media = path.match(/^\/api\/media\/([a-f0-9-]+)(\/file|\/reuse)?$/);
      if (media) {
        const id = parse(identifier, media[1]);
        if (['GET', 'HEAD'].includes(method) && media[2] === '/file') return serveMedia(store, id, req, res);
        if (method === 'POST' && media[2] === '/reuse') {
          const { assetId } = parse(z.object({ assetId: identifier }), await readJson(req));
          return json(res, reuseMedia(store, id, assetId), 201);
        }
        if (method === 'POST' && !media[2]) {
          return json(res, uploadMedia(store, id, searchParams.get('name'), await readBytes(req, uploadLimit)), 201);
        }
      }
      const analytics = path.match(/^\/api\/analytics\/([a-f0-9-]+)(\/youtube)?$/);
      if (method === 'POST' && analytics) {
        const project = store.get(parse(identifier, analytics[1]));
        const input = await readJson(req, 4_000_000);
        if (analytics[2]) {
          const report = parse(z.object({
            publicationId: identifier, start: z.iso.date(), end: z.iso.date(), collectedAt: z.iso.date()
          }), input);
          const publication = store.get(report.publicationId);
          if (project.kind !== 'project' || publication.type !== 'publication' || publication.scopeId !== project.id) {
            throw new AppError(400, 'Choose a publication from this project.');
          }
          const rows = await youtubeAnalytics(publication, report, {
            token: env.YOUTUBE_ANALYTICS_ACCESS_TOKEN, signal: cancel.signal
          });
          const result = rows.length ? saveAnalytics(store, project, rows) : { created: 0, updated: 0, unchanged: 0 };
          return json(res, { ...result, reportedDays: rows.length });
        }
        if (input?.snapshot) return json(res, saveAnalytics(store, project, [parse(analyticsSchema, {
          ...input.snapshot, origin: 'manual'
        })]));
        const { csv, ...options } = parse(z.object({
          publicationId: identifier, csv: z.string().min(1).max(1_200_000),
          collectedAt: z.iso.date(), start: z.iso.date().optional(), end: z.iso.date().optional()
        }), input);
        return json(res, importAnalytics(store, project, csv, options));
      }
      const source = path.match(/^\/api\/sources\/([a-f0-9-]+)(\/arxiv)?$/);
      if (source) {
        const id = parse(identifier, source[1]);
        const record = store.get(id);
        if (record.type !== 'source') throw new AppError(400, 'Choose a research source.');
        if (method === 'GET' && !source[2]) {
          const savedVersion = searchParams.get('version');
          const row = savedVersion ? store.revision(id, parse(version, Number(savedVersion))) : record;
          return json(res, row.sourceText ?? null);
        }
        if (method === 'PUT' && !source[2]) {
          const { version: expected, text } = parse(z.object({
            version, text: z.string().trim().min(1).max(sourceTextLimit)
          }), await readJson(req, 4_000_000));
          return json(res, saveSourceText(store, id, {
            text, url: record.url || undefined, provenance: 'creator-provided', retrievedAt: new Date().toISOString()
          }, expected));
        }
        if (method === 'POST' && source[2] === '/arxiv') {
          const input = parse(z.object({ version, paper: title }), await readJson(req));
          if (input.version !== record.version) throw new AppError(409, 'This source has a newer revision.');
          const text = await arxiv(input.paper, { signal: cancel.signal });
          return json(res, saveSourceText(store, id, text, input.version));
        }
      }
      const claim = path.match(/^\/api\/evidence\/([a-f0-9-]+)$/);
      if (claim && method === 'POST') return json(res, linkEvidence(store, parse(identifier, claim[1]), await readJson(req)));
      if (claim && method === 'DELETE') {
        const { version: expected, index } = parse(z.object({ version, index: z.number().int().nonnegative() }), await readJson(req));
        const record = store.get(parse(identifier, claim[1]));
        if (record.type !== 'claim' || !record.evidence?.[index]) throw new AppError(404, 'Evidence link not found.');
        return json(res, store.transaction(() => store.update(record.id, {
          evidence: record.evidence.filter((_, position) => position !== index)
        }, expected)));
      }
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
          return json(res, patchRecord(store, id, { version: body.version, changes: row.data }, true));
        }
        if (method === 'POST' && resource === 'commission') return json(res, store.commission(id), 201);
        if (method === 'POST' && resource === 'review') {
          const body = parse(z.object({
            status: z.enum(['accepted', 'rejected']), body: prose.optional(), reason: prose.optional(),
            applyToScript: z.boolean().optional()
          }), await readJson(req));
          return json(res, store.decide(id, body));
        }
      }
      if (method === 'POST' && path === '/api/ai/check') {
        await readJson(req);
        if (!provider) throw new AppError(503, 'Add your API key to .env and restart sys-revise.');
        const completion = await provider.complete([
          { role: 'system', content: 'Reply with the exact JSON object {"status":"ok"}.' },
          { role: 'user', content: 'Check the sys-revise model connection.' }
        ], cancel.signal);
        let status;
        try {
          status = JSON.parse(completion.text)?.status;
        } catch {
          throw new AppError(502, 'The model replied, but its output was not valid JSON.');
        }
        if (status !== 'ok' || (completion.finish && completion.finish !== 'stop')) {
          throw new AppError(502, 'The model returned an incomplete connection check.');
        }
        return json(res, { provider: provider.label, model: provider.model });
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
        return json(res, await search({ query, provider }, cancel.signal));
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
        const payload = JSON.stringify(exportBackup(store));
        if (Buffer.byteLength(payload) > backupLimit) {
          throw new AppError(413, 'This workspace exceeds the JSON backup limit. Use the SQLite backup download.');
        }
        res.setHeader('Content-Disposition', 'attachment; filename="sys-revise-backup.json"');
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        return res.end(payload);
      }
      if (method === 'GET' && path === '/api/backup.sqlite') return await downloadDatabase(store, res);
      if (method === 'POST' && path === '/api/backup') return json(res, importBackup(store, await readJson(req, backupLimit)));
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
  server.listen(port, '127.0.0.1', () => console.log(`sys-revise is open at http://127.0.0.1:${port}`));
}
