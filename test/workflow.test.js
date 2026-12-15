import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { test } from 'node:test';
import { createApplication } from '../src/server.js';
import { indexWorksheet, worksheetId } from '../src/methodology.js';
import { sha256 } from '../src/store.js';
import { fetchArxivText } from '../src/evidence.js';
import { fetchYouTubeAnalytics } from '../src/analytics.js';

const explainer = 'an-idiot-explains';
const diary = 'creative-diaries';
const fallback = Array.from({ length: 40 }, (_, index) => {
  const number = String(index + 1).padStart(2, '0');
  return `### ${number}. Test section ${number}\n\nFunctional test methodology identifier ${number}.\n\n`;
}).join('') + '## INITIAL ACTIVATION\n\nFunctional test activation clause.\n';

async function listen(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return `http://127.0.0.1:${server.address().port}`;
}

async function setup(t, { missing = false, providerError = false, contextTokens, arxiv, youtubeAnalytics, research, competitorSearch } = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'sys-revise-test-'));
  const bundled = new URL('../An idiot explains worksheet.md', import.meta.url);
  const original = await readFile(bundled, 'utf8').catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return fallback;
  });
  const worksheet = join(directory, 'an idiot explains worksheet.md');
  if (!missing) await writeFile(worksheet, original);
  const captures = [];
  const sourceId = { id: undefined };
  const mock = createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const payload = JSON.parse(raw);
    captures.push(payload);
    if (providerError) return res.writeHead(503).end();
    const discovery = payload.messages[0].content.includes('Operation: discover.');
    const selected = JSON.parse(payload.messages[1].content).selectedPassage;
    const questionnaire = payload.messages[0].content.includes('Operation: questionnaire.');
    const screening = payload.messages[0].content.includes('Operation: screening.');
    const reviewed = JSON.parse(payload.messages[1].content).reviewedPublications?.[0];
    const response = reviewed
      ? { summary: 'A conditional lesson', suggestions: [{
        title: 'Show the result before the explanation', body: 'Try a brief reveal in a comparable video and record the effect.', type: 'memory-lesson',
        retrospectiveId: reviewed.id
      }] }
      : screening
      ? { summary: 'Test the narrower premise', suggestions: [{ title: 'Screen the investigation',
        body: 'The source motivates a bounded comparison.', type: 'candidate-review',
        review: { status: 'needs experiment', premise: 'Compare two equal waits with distinct indicators.',
          evidenceIds: [sourceId.id, 'a4f9a9c8-21d8-43aa-affe-b0e80cda8820'], uncertainties: 'Run a controlled comparison.' }
      }] }
      : questionnaire
      ? { summary: 'One question', suggestions: [{
        title: 'How will you test it?', body: 'Pick a comparable method.', type: 'question',
        question: { format: 'single', options: ['Together', 'Separately'], example: 'Match the conditions.' }
      }] }
      : selected
      ? { summary: 'A precise edit', suggestions: [{ title: 'Replace the selected words', body: 'warm color', type: 'script' }] }
      : discovery
      ? { summary: 'A catalogue', candidates: [{
        title: 'Which progress bar feels quicker?', premise: 'Compare identical waits.',
        sourceIds: sourceId.id ? [sourceId.id, 'a4f9a9c8-21d8-43aa-affe-b0e80cda8820'] : []
      }] }
      : { summary: 'An open research question', suggestions: [{
        title: 'Measure the perceived wait', body: 'Compare two animations.', type: 'experiment'
      }] };
    return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
      choices: [{ message: { content: JSON.stringify(response) }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 100, completion_tokens: 50 }
    }));
  });
  const providerURL = await listen(mock);
  const { server } = createApplication({
    dataPath: directory,
    arxiv, youtubeAnalytics, research, competitorSearch,
    env: {
      SYS_REVISE_WORKSHEET: worksheet,
      OPENAI_BASE_URL: providerURL,
      OPENAI_MODEL: 'test-model',
      ...(youtubeAnalytics ? { YOUTUBE_ANALYTICS_ACCESS_TOKEN: 'mock-readonly-test-token' } : {}),
      SYS_REVISE_CONTEXT_TOKENS: contextTokens
    }
  });
  const base = await listen(server);
  t.after(async () => {
    const closed = [once(server, 'close'), once(mock, 'close')];
    server.close();
    mock.close();
    await Promise.all(closed);
    await rm(directory, { recursive: true, force: true });
  });
  async function req(path, method = 'GET', value, status = 200) {
    const response = await fetch(base + path, {
      method, ...(value === undefined ? {} : {
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value)
      })
    });
    const data = await response.json();
    assert.equal(response.status, status, JSON.stringify(data).slice(0, 1500));
    return data;
  }
  const create = (kind, data, scopeId) => req('/api/records', 'POST', { kind, data, scopeId }, 201);
  return { req, create, original, captures, sourceId, worksheet, base };
}

test('media uploads, shared assets, byte ranges and backups preserve the same file', async t => {
  const app = await setup(t);
  const project = await app.create('project', { title: 'Storyboard', primaryPillar: diary });
  const other = await app.create('project', { title: 'Second storyboard', primaryPillar: diary });
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+nmX0AAAAASUVORK5CYII=', 'base64');
  const upload = await fetch(`${app.base}/api/media/${project.id}?name=test.png`, { method: 'POST', body: png });
  assert.equal(upload.status, 201);
  const asset = await upload.json();
  assert.equal(asset.media.hash, sha256(png));
  assert.equal(asset.includeInAI, false);
  const denied = await fetch(`${app.base}/api/media/${project.id}?name=fake.png`, {
    method: 'POST', body: '<script>alert(1)</script>'
  });
  assert.equal(denied.status, 415);
  const scene = await app.create('artifact', { type: 'script', title: 'Scene 1', body: 'Action' }, project.id);
  const shot = await app.create('artifact', { type: 'shot', title: 'Overhead close-up', production: {
    sceneId: scene.id, assetId: asset.id, duration: 4
  } }, project.id);
  assert.equal(shot.production.sceneId, scene.id);
  await app.req(`/api/records/${scene.id}`, 'PATCH', {
    version: scene.version, changes: { production: { assetId: asset.id, order: 1, duration: 6 } }
  });
  await app.req('/api/records', 'POST', {
    kind: 'artifact', scopeId: other.id, data: { type: 'shot', title: 'Unlinked', production: { sceneId: scene.id } }
  }, 400);
  const reuse = await app.req(`/api/media/${other.id}/reuse`, 'POST', { assetId: asset.id }, 201);
  assert.equal(reuse.media.hash, asset.media.hash);
  assert.equal((await app.req(`/api/media/${other.id}/reuse`, 'POST', { assetId: asset.id }, 201)).id, reuse.id);
  const partial = await fetch(`${app.base}/api/media/${reuse.id}/file`, { headers: { Range: 'bytes=0-7' } });
  assert.equal(partial.status, 206);
  assert.equal(partial.headers.get('content-range'), `bytes 0-7/${png.length}`);
  assert.deepEqual(Buffer.from(await partial.arrayBuffer()), png.subarray(0, 8));
  const backup = await app.req('/api/backup');
  assert.equal(backup.media.length, 1);
  const sqlite = await fetch(`${app.base}/api/backup.sqlite`);
  assert.equal(Buffer.from(await sqlite.arrayBuffer()).subarray(0, 16).toString(), 'SQLite format 3\u0000');
  const restored = await setup(t);
  const corrupt = structuredClone(backup);
  corrupt.media[0].bytes = 'aGVsbG8=';
  await restored.req('/api/backup', 'POST', corrupt, 400);
  await restored.req('/api/backup', 'POST', backup);
  const download = await fetch(`${restored.base}/api/media/${asset.id}/file`);
  assert.equal(download.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), png);
});

test('analytics import validates windows and uses versioned updates for repeated reports', async t => {
  const { create, req } = await setup(t);
  const project = await create('project', { title: 'Publications', primaryPillar: diary });
  const publication = await create('artifact', {
    type: 'publication', title: 'First video', publication: { platform: 'YouTube', publishedAt: '2026-12-01' }
  }, project.id);
  const endpoint = `/api/analytics/${project.id}`;
  const input = {
    publicationId: publication.id, collectedAt: '2026-12-12',
    csv: 'Date,Views,Average view duration,Impressions click-through rate (%)\n2026-12-01,300,1:30,12.5%\nTotal,300,1:30,12.5%'
  };
  assert.deepEqual(await req(endpoint, 'POST', input), { created: 1, updated: 0, unchanged: 0, ignored: 1 });
  assert.equal((await req(endpoint, 'POST', input)).unchanged, 1);
  assert.equal((await req(endpoint, 'POST', { ...input, csv: input.csv.replace('300', '301') })).updated, 1);
  await req(endpoint, 'POST', { ...input, collectedAt: '2026-11-01' }, 400);
  const projectData = await req(`/api/scope/${project.id}`);
  const snapshot = projectData.artifacts.find(item => item.type === 'analytics');
  assert.deepEqual(snapshot.analytics.metrics, { views: 301, avgViewDuration: 90, ctr: 12.5 });
  assert.equal(snapshot.version, 2);
  assert.equal(snapshot.analytics.start, '2026-12-01');
});

test('YouTube report retrieval keeps the actual returned days and maps units without exposing credentials', async t => {
  const { create, req } = await setup(t, { youtubeAnalytics: (publication, window, options) =>
    fetchYouTubeAnalytics(publication, window, { ...options, fetcher: async (url, request) => {
      assert.equal(url.origin, 'https://youtubeanalytics.googleapis.com');
      assert.equal(url.searchParams.get('filters'), 'video==nV-3DZoAcsE');
      assert.equal(url.searchParams.get('dimensions'), 'day');
      assert.equal(request.headers.Authorization, 'Bearer mock-readonly-test-token');
      return Response.json({
        columnHeaders: ['day', 'views', 'estimatedMinutesWatched', 'averageViewDuration'].map(name => ({ name })),
        rows: [['2026-12-01', 40, 120, 75]]
      });
    } }) });
  const project = await create('project', { title: 'YouTube coverage', primaryPillar: diary });
  const publication = await create('artifact', {
    type: 'publication', title: 'Published essay', url: 'https://youtu.be/nV-3DZoAcsE'
  }, project.id);
  const imported = await req(`/api/analytics/${project.id}/youtube`, 'POST', {
    publicationId: publication.id, start: '2026-12-01', end: '2026-12-05', collectedAt: '2026-12-12'
  });
  assert.equal(imported.reportedDays, 1);
  const snapshots = (await req(`/api/scope/${project.id}`)).artifacts.filter(item => item.type === 'analytics');
  assert.equal(snapshots[0].analytics.end, '2026-12-01');
  assert.equal(snapshots[0].analytics.metrics.watchHours, 2);
  assert.equal(snapshots[0].analytics.origin, 'youtube');
  assert.ok(!JSON.stringify(await req('/api/backup')).includes('mock-readonly-test-token'));
});

test('an exact passage stays tied to its source revision and private passages stay out of AI requests', async t => {
  const quote = 'The study reported a shorter perceived wait in the comparison condition.';
  const rawText = `The comparison used two approaches. ${quote} The sample came from a single setting.`;
  const { create, req, captures } = await setup(t, {
    arxiv: (id, options) => fetchArxivText(id, { ...options, fetcher: async url => {
      assert.equal(url, 'https://arxiv.org/html/2601.01234v2');
      return new Response(`<main><article><h1>Comparison test</h1><p>${rawText}</p></article></main>`,
        { headers: { 'Content-Type': 'text/html' } });
    } })
  });
  const project = await create('project', { title: 'Research evidence', primaryPillar: explainer });
  const source = await create('artifact', { type: 'source', title: 'Archived comparison' }, project.id);
  const claim = await create('artifact', { type: 'claim', title: 'Possible difference in perception' }, project.id);
  const capture = await req(`/api/sources/${source.id}/arxiv`, 'POST', { version: source.version, paper: '2601.01234v2' });
  assert.equal(capture.status, 'accessed');
  const link = { version: claim.version, sourceId: source.id, sourceVersion: capture.version, relation: 'qualifies', quote };
  await req(`/api/evidence/${claim.id}`, 'POST', { ...link, quote: 'This passage is missing.' }, 422);
  const linked = await req(`/api/evidence/${claim.id}`, 'POST', link);
  assert.equal(linked.evidence[0].sourceVersion, 2);
  const changed = await req(`/api/sources/${source.id}`, 'PUT', {
    version: capture.version, text: 'The creator saved an updated version.'
  });
  const original = await req(`/api/sources/${source.id}?version=2`);
  assert.ok(original.text.includes(quote));
  await req('/api/ai', 'POST', { scopeId: project.id, operation: 'research' });
  assert.ok(captures[0].messages[1].content.includes(quote));
  assert.ok(!captures[0].messages[1].content.includes(rawText));
  await req(`/api/records/${source.id}`, 'PATCH', { version: changed.version, changes: { includeInAI: false } });
  await req('/api/ai', 'POST', { scopeId: project.id, operation: 'research' });
  assert.ok(!captures[1].messages[1].content.includes(quote));
});

test('discovery and existing-project research send authentic worksheet sections and approved memory to the model', async t => {
  const { req, create, original, captures, sourceId, worksheet } = await setup(t);
  const originalHash = sha256(original);
  const index = indexWorksheet(original);
  const section = number => {
    const entry = index.find(item => item.id === number);
    return original.slice(entry.start, entry.end);
  };
  const doc = await req(`/api/methodology/${worksheetId}`);
  assert.equal(doc.activeHash, originalHash);
  assert.equal(doc.content, original);
  assert.equal(doc.sectionIndex.length, 41);
  const memory = await create('memory', { title: 'Audience voice', body: 'Choose the smaller real test.', status: 'approved' });
  await create('memory', { title: 'Unapproved rule', body: 'Never inspect a stopwatch.', status: 'proposed' });
  const session = await create('session', { pillars: [explainer] });
  const source = await create('artifact', { title: 'Existing source', type: 'source', status: 'metadata only' }, session.id);
  sourceId.id = source.id;
  const discovery = await req('/api/ai', 'POST', { scopeId: session.id, operation: 'discover' });
  const discoverPrompt = captures[0].messages[0].content;
  assert.ok(discoverPrompt.includes(section('09')));
  assert.ok(discoverPrompt.includes(section('19')));
  assert.ok(discoverPrompt.includes('Editorial practice'));
  assert.ok(discoverPrompt.includes('Choose the smaller real test.'));
  assert.ok(!discoverPrompt.includes('Never inspect a stopwatch.'));
  const candidateId = discovery[0].records[0];
  const candidate = await req(`/api/scope/${candidateId}`);
  assert.deepEqual(candidate.record.sourceIds, [source.id]);

  const candidateFeedback = await create('artifact', { title: 'Creator feedback', type: 'feedback', body: 'Use printed examples.' }, candidateId);
  const commissioned = await req(`/api/commission/${candidateId}`, 'POST', undefined, 201);
  assert.equal((await req(`/api/commission/${candidateId}`, 'POST', undefined, 201)).id, commissioned.id);
  const project = await req(`/api/scope/${commissioned.id}`);
  assert.deepEqual(new Set(project.artifacts.map(item => item.id)), new Set([source.id, candidateFeedback.id]));
  assert.equal(project.sourceRun.id, discovery[0].runId);

  const existing = await create('project', { title: 'An existing project', primaryPillar: explainer, mode: 'Deep' });
  const hidden = await create('artifact', { title: 'Private paragraph', body: 'Private text.', type: 'script', includeInAI: false }, existing.id);
  const record = await create('artifact', { title: 'Test record', type: 'observation', body: 'The timings were identical.' }, existing.id);
  await req('/api/ai', 'POST', { scopeId: existing.id, operation: 'research' });
  assert.ok(captures[1].messages[0].content.includes(original));
  assert.ok(captures[1].messages[1].content.includes(record.id));
  assert.ok(!captures[1].messages[1].content.includes(hidden.id));
  const log = (await req(`/api/scope/${existing.id}`)).runs[0];
  const logged = log.trace.documents.find(document => document.id === worksheetId);
  assert.deepEqual(logged, { id: worksheetId, hash: originalHash, sections: index.map(item => item.id) });
  assert.deepEqual(log.trace.memoryIds, [memory.id]);

  const revised = original.replace(/^### 11\. [^\r\n]+/m, heading => `${heading}\n\nCreator revision for research context.`);
  const version = await req(`/api/methodology/${worksheetId}`, 'PUT', { content: revised, expectedHash: originalHash });
  await req('/api/ai', 'POST', { scopeId: existing.id, operation: 'research' });
  assert.ok(captures[2].messages[0].content.includes(revised));
  assert.equal(sha256(await readFile(worksheet)), originalHash);
  const history = await req(`/api/scope/${existing.id}`);
  assert.equal(history.runs[0].trace.documents.find(document => document.id === worksheetId).hash, version.activeHash);
  assert.equal(history.runs[1].trace.documents.find(document => document.id === worksheetId).hash, originalHash);
  const snapshot = await req(`/api/methodology/${worksheetId}/revisions/${originalHash}`);
  assert.equal(snapshot.content, original);
  assert.equal((await req(`/api/methodology/${worksheetId}`)).activeHash, version.activeHash);
  await req(`/api/methodology/${worksheetId}`, 'POST', { hash: originalHash, expectedHash: version.activeHash });
  assert.equal((await req(`/api/methodology/${worksheetId}`)).activeHash, originalHash);
});

test('diary discovery is independent and a hybrid receives only relevant specialist sections', async t => {
  const { req, create, original, captures } = await setup(t);
  const session = await create('session', { pillars: [diary] });
  const worksheet = indexWorksheet(original);
  const sample = worksheet.find(section => section.id === '13');
  const experiment = original.slice(sample.start, sample.end);
  await req('/api/ai', 'POST', { scopeId: session.id, operation: 'discover' });
  assert.ok(captures[0].messages[0].content.includes('Creative Diaries'));
  assert.ok(!captures[0].messages[0].content.includes(worksheetId));
  const hybrid = await create('project', { title: 'Hybrid', primaryPillar: diary, secondaryPillars: [explainer] });
  const logs = await req('/api/ai/preview', 'POST', { scopeId: hybrid.id, operation: 'experiment' });
  await req('/api/ai', 'POST', { scopeId: hybrid.id, operation: 'experiment' });
  assert.ok(captures[1].messages[0].content.includes(experiment));
  assert.ok(!captures[1].messages[0].content.includes(original));
  const trace = logs[0].documents.find(document => document.id === worksheetId);
  assert.deepEqual(trace.sections, ['13', '30']);
});

test('a missing worksheet blocks its pillar and independent pillars can continue', async t => {
  const { req, create, captures } = await setup(t, { missing: true });
  const session = await create('session', { pillars: [explainer, diary] });
  const result = await req('/api/ai', 'POST', { scopeId: session.id, operation: 'discover' });
  assert.match(result[0].error, /worksheet|methodology/i);
  assert.ok(result[1].records.length);
  assert.equal(captures.length, 1);
  const project = await create('project', { title: 'Explainer project', primaryPillar: explainer });
  await req('/api/ai', 'POST', { scopeId: project.id, operation: 'research' }, 422);
  assert.equal(captures.length, 1);
});

test('a context limit blocks an oversize payload before it reaches the provider', async t => {
  const { req, create, captures } = await setup(t, { contextTokens: '1000' });
  const project = await create('project', { title: 'Explainer project', primaryPillar: explainer });
  const response = await req('/api/ai', 'POST', { scopeId: project.id, operation: 'research' }, 422);
  assert.match(response.error, /model context/i);
  assert.equal(captures.length, 0);
});

test('script revisions, proposal review and backup restoration preserve creator work', async t => {
  const first = await setup(t);
  const project = await first.create('project', { title: 'Creator diary', primaryPillar: diary });
  const script = await first.create('artifact', { title: 'Opening', type: 'script', body: 'First draft' }, project.id);
  const updated = await first.req(`/api/records/${script.id}`, 'PATCH', { version: script.version, changes: { body: 'Second draft', url: null } });
  await first.req(`/api/records/${script.id}`, 'PATCH', { version: script.version, changes: { body: 'Stale draft' } }, 409);
  const restored = await first.req(`/api/records/${script.id}/restore`, 'POST', { version: updated.version, revision: script.version });
  assert.equal(restored.body, 'First draft');

  const run = await first.req('/api/ai', 'POST', { scopeId: project.id, operation: 'script' });
  const proposal = run[0].records[0];
  await first.req(`/api/review/${proposal}`, 'POST', { status: 'accepted', body: 'An approved fragment', reason: 'Specific and filmable' });
  await first.req(`/api/review/${proposal}`, 'POST', { status: 'rejected' }, 409);
  const backup = await first.req('/api/backup');
  assert.equal(backup.format, 'sys-revise/2');
  const second = await setup(t);
  const corrupted = structuredClone(backup);
  corrupted.tables.document_revisions[0].content += '\nUnexpected content';
  await second.req('/api/backup', 'POST', corrupted, 400);
  await second.req('/api/backup', 'POST', { ...backup, format: 'faust-pixel/2' });
  const restoredProject = await second.req(`/api/scope/${project.id}`);
  assert.equal(restoredProject.artifacts.find(item => item.id === script.id).body, 'First draft');
  assert.ok(restoredProject.artifacts.some(item => item.body === 'An approved fragment'));
  assert.ok(restoredProject.artifacts.some(item => item.type === 'feedback'));
  assert.equal(restoredProject.runs[0].status, 'completed');
});

test('provider failures leave workspace data editable and preserve the failure in run history', async t => {
  const { req, create } = await setup(t, { providerError: true });
  const project = await create('project', { title: 'An existing project', primaryPillar: explainer });
  await req('/api/ai', 'POST', { scopeId: project.id, operation: 'questionnaire' }, 502);
  const script = await create('artifact', { title: 'Opening', type: 'script', body: 'Writing offline' }, project.id);
  const workspace = await req(`/api/scope/${project.id}`);
  assert.equal(workspace.runs[0].status, 'failed');
  assert.equal(workspace.artifacts[0].id, script.id);
});

test('selected script revisions are opt-in, recoverable and blocked if the passage changed', async t => {
  const { req, create, captures } = await setup(t);
  const project = await create('project', { title: 'Selective editing', primaryPillar: diary });
  const script = await create('artifact', { type: 'script', title: 'Opening', body: 'A cool color appears.' }, project.id);
  const input = {
    scopeId: project.id, operation: 'script', artifactIds: [script.id],
    selection: { artifactId: script.id, start: 2, end: 12, version: script.version }
  };
  const run = await req('/api/ai', 'POST', input);
  const suggestionId = run[0].records[0];
  assert.equal(JSON.parse(captures[0].messages[1].content).selectedPassage, 'cool color');
  assert.equal((await req(`/api/scope/${project.id}`)).artifacts.find(item => item.id === script.id).body, script.body);
  await req(`/api/review/${suggestionId}`, 'POST', { status: 'accepted', applyToScript: true, body: 'golden color' });
  const revisions = await req(`/api/records/${script.id}/history`);
  assert.equal(revisions[0].data.body, 'A golden color appears.');
  assert.equal(revisions[1].data.body, 'A cool color appears.');
  const selection = { ...input.selection, version: revisions[0].version, end: 14 };
  const later = await req('/api/ai', 'POST', { ...input, selection });
  await req(`/api/records/${script.id}`, 'PATCH', { version: revisions[0].version, changes: { body: 'A green color appears.' } });
  await req(`/api/review/${later[0].records[0]}`, 'POST', { status: 'accepted', applyToScript: true }, 409);
  await req('/api/ai', 'POST', { ...input, artifactIds: [] }, 400);
});

test('saved searches preserve query provenance, deduplicate results and transfer to commissioned work', async t => {
  const calls = [];
  const app = await setup(t, {
    research: async query => {
      calls.push(query);
      return [{
        title: 'Perceived waiting time', body: 'Publication metadata', url: 'https://doi.org/10.0000/test',
        source: { provider: 'Crossref', retrievedAt: '2026-12-14T12:00:00.000Z', access: 'Bibliographic metadata' }
      }];
    }
  });
  const { req, create } = app;
  const session = await create('session', { pillars: [explainer] });
  const candidate = await create('candidate', {
    title: 'A shorter wait', premise: 'Compare two progress bars.', primaryPillar: explainer
  }, session.id);
  const queuePath = `/api/search-queue/${candidate.id}`;
  const queued = await req(queuePath, 'POST', { query: 'perceived progress indicators', provider: 'crossref' }, 201);
  const same = await req(queuePath, 'POST', { query: 'Perceived progress indicators', provider: 'crossref' }, 201);
  assert.equal(same.id, queued.id);
  assert.deepEqual(calls, []);
  const runPath = `/api/search-task/${queued.id}/run`;
  const first = await req(runPath, 'POST', { version: queued.version });
  const second = await req(runPath, 'POST', { version: first.task.version });
  assert.deepEqual(calls, ['perceived progress indicators', 'perceived progress indicators']);
  assert.deepEqual(first.task.searchTask.resultIds, second.task.searchTask.resultIds);
  const project = await req(`/api/commission/${candidate.id}`, 'POST', undefined, 201);
  const workspace = await req(`/api/scope/${project.id}`);
  assert.equal(workspace.artifacts.filter(item => item.type === 'source').length, 1);
  const source = workspace.artifacts.find(item => item.id === first.task.searchTask.resultIds[0]);
  assert.equal(source.status, 'metadata only');
  assert.equal(source.relatedIds[0], queued.id);
  assert.ok(workspace.artifacts.some(item => item.id === queued.id));
  const original = await req(`/api/scope/${candidate.id}`);
  assert.deepEqual(original.record.sourceIds, [source.id]);
  const missing = await req(queuePath, 'POST', { query: 'similar videos', provider: 'youtube' }, 201);
  await req(`/api/search-task/${missing.id}/run`, 'POST', { version: missing.version }, 503);
  const state = (await req(`/api/scope/${candidate.id}`)).artifacts.find(item => item.id === missing.id);
  assert.equal(state.searchTask.state, 'failed');
  assert.deepEqual(state.searchTask.resultIds, []);
});

test('questionnaire keeps branch rules, versioned original answers and worksheet-backed proposals', async t => {
  const { req, create, captures, original } = await setup(t);
  const project = await create('project', { title: 'Questionnaire project', primaryPillar: explainer });
  const parent = await create('artifact', {
    type: 'question', title: 'Can it be demonstrated?', question: { format: 'single', options: ['Yes', 'Unsure'] }
  }, project.id);
  const child = await create('artifact', {
    type: 'question', title: 'What can you measure?',
    question: { format: 'markdown', branch: { questionId: parent.id, operator: 'matches', value: 'Yes' } }
  }, project.id);
  const path = `/api/questionnaire/${project.id}`;
  const input = { questionId: child.id, questionVersion: child.version, state: 'answered', value: '  Time and **accuracy**.  ' };
  await req(path, 'POST', input, 409);
  await req(path, 'POST', { questionId: parent.id, questionVersion: parent.version, state: 'answered', value: 'Invalid' }, 400);
  const answer = await req(path, 'POST', {
    questionId: parent.id, questionVersion: parent.version, state: 'answered', value: 'Yes'
  }, 201);
  const first = await req(path, 'POST', input, 201);
  assert.equal(first.response.value, input.value);
  const revised = await req(path, 'POST', { ...input, value: 'Time only.', expectedVersion: first.version }, 201);
  assert.equal(revised.id, first.id);
  assert.equal((await req(`/api/records/${first.id}/history`))[1].data.response.value, input.value);
  const plan = await req('/api/ai', 'POST', { scopeId: project.id, operation: 'questionnaire' });
  const heading = indexWorksheet(original).find(section => section.id === '10').heading;
  assert.ok(captures[0].messages[0].content.includes(heading));
  assert.ok(captures[0].messages[1].content.includes('Time only.'));
  const reviewed = await req(`/api/review/${plan[0].records[0]}`, 'POST', { status: 'accepted' });
  const saved = (await req(`/api/scope/${project.id}`)).artifacts.find(item => item.id === reviewed.acceptedArtifactId);
  assert.deepEqual(saved.question.options, ['Together', 'Separately']);
  await req(`/api/records/${parent.id}`, 'PATCH', {
    version: parent.version, changes: { question: { ...parent.question, branch: { questionId: child.id, operator: 'answered' } } }
  }, 400);
  await req(path, 'POST', {
    questionId: parent.id, questionVersion: parent.version, expectedVersion: answer.version, state: 'dismissed'
  }, 201);
  await req(path, 'POST', { ...input, expectedVersion: revised.version }, 409);
});

test('screening keeps a proposed decision separate and records the evidence and old premise on approval', async t => {
  const { req, create, captures, sourceId } = await setup(t);
  const session = await create('session', { pillars: [explainer] });
  const candidate = await create('candidate', {
    title: 'A faster screen', premise: 'Make a wait shorter.', primaryPillar: explainer
  }, session.id);
  const record = await create('artifact', { title: 'Reference lead', type: 'source', status: 'metadata only' }, candidate.id);
  sourceId.id = record.id;
  const pass = await req('/api/ai', 'POST', { operation: 'screening', scopeId: candidate.id });
  const before = await req(`/api/scope/${candidate.id}`);
  assert.equal(before.record.premise, 'Make a wait shorter.');
  assert.equal(before.record.status, 'captured');
  assert.match(captures[0].messages[1].content, /metadata only/);
  const proposal = before.suggestions.find(item => item.id === pass[0].records[0]);
  assert.deepEqual(proposal.screening.evidenceVersions, [{ id: record.id, version: 1 }]);
  await req(`/api/review/${proposal.id}`, 'POST', { status: 'accepted' });
  const after = await req(`/api/scope/${candidate.id}`);
  assert.equal(after.record.status, 'needs experiment');
  assert.equal(after.record.premise, 'Compare two equal waits with distinct indicators.');
  assert.ok(after.record.premiseVariants.includes(before.record.premise));
  assert.deepEqual(after.artifacts.find(item => item.screening).screening.evidenceIds, [record.id]);

  const second = await req('/api/ai', 'POST', { operation: 'screening', scopeId: candidate.id });
  await req(`/api/records/${record.id}`, 'PATCH', { version: record.version, changes: { body: 'Revised citation note.' } });
  await req(`/api/review/${second[0].records[0]}`, 'POST', { status: 'accepted' }, 409);
});

test('library references and timestamped observations enter context only when linked and approved', async t => {
  const { req, create, captures } = await setup(t);
  const project = await create('project', { title: 'Creative study', primaryPillar: diary });
  const reference = await req('/api/library', 'POST', {
    type: 'reference', title: 'Study of a visual reveal', includeInAI: true,
    reference: { format: 'Video', access: 'Watched or read', credit: 'Study source' }
  }, 201);
  const reveal = await req(`/api/library/${reference.id}/notes`, 'POST', {
    title: 'The paper frame moves', body: 'The reveal follows a pause.', includeInAI: true,
    outline: { kind: 'Reveal', at: 23.5, end: 26, access: 'Creator observation' }
  }, 201);
  const opening = await req(`/api/library/${reference.id}/notes`, 'POST', {
    title: 'An early observation', body: 'A private note.', includeInAI: false,
    outline: { kind: 'Opening', at: 2, access: 'Creator observation' }
  }, 201);
  const entry = await req(`/api/library/${reference.id}`);
  assert.deepEqual(entry.notes.map(item => item.id), [opening.id, reveal.id]);
  await req('/api/ai', 'POST', { operation: 'comedy', scopeId: project.id });
  assert.ok(!captures[0].messages[1].content.includes(reference.title));
  const pin = await req(`/api/library/${reference.id}/attach`, 'POST', { scopeId: project.id }, 201);
  assert.equal((await req(`/api/library/${reference.id}/attach`, 'POST', { scopeId: project.id }, 201)).id, pin.id);
  await req('/api/ai', 'POST', { operation: 'comedy', scopeId: project.id });
  assert.ok(captures[1].messages[1].content.includes('The reveal follows a pause.'));
  assert.ok(!captures[1].messages[1].content.includes('A private note.'));
  const latest = (await req(`/api/scope/${project.id}`)).runs[0];
  assert.deepEqual(latest.trace.libraryRevisions, [{ id: reference.id, version: 1 }, { id: reveal.id, version: 1 }]);
  await req(`/api/records/${reference.id}`, 'PATCH', { version: 1, changes: { includeInAI: false } });
  await req('/api/ai', 'POST', { operation: 'comedy', scopeId: project.id });
  assert.ok(!captures[2].messages[1].content.includes(reference.title));
  const technique = await req('/api/library', 'POST', { catalogueIndex: 4 }, 201);
  assert.ok(technique.technique.operations.includes('comedy'));
  const other = await setup(t);
  await other.req('/api/backup', 'POST', await req('/api/backup'));
  const restored = await other.req(`/api/library/${reference.id}`);
  assert.equal(restored.notes[1].outline.at, 23.5);
});

test('story workshops preserve links, track joke occurrences and identify reversed beats', async t => {
  const { create, req, captures } = await setup(t);
  const project = await create('project', { title: 'Comic narrative', primaryPillar: diary });
  const other = await create('project', { title: 'Independent narrative', primaryPillar: diary });
  const setupBeat = await create('artifact', { title: 'Hold the card', type: 'comedy', story: {
    order: 2, role: 'Setup', purpose: 'Introduce the familiar cue.'
  } }, project.id);
  const payoff = await create('artifact', { title: 'Reveal the reverse', type: 'beat', story: {
    order: 1, role: 'Payoff'
  } }, project.id);
  const unrelated = await create('artifact', { title: 'Other scene', type: 'beat' }, other.id);
  const relation = { fromId: setupBeat.id, toId: payoff.id, kind: 'Setup and payoff' };
  await req('/api/records', 'POST', { kind: 'artifact', scopeId: project.id, data: {
    title: 'Invalid link', type: 'story-link', storyLink: { ...relation, toId: unrelated.id }
  } }, 400);
  await create('artifact', { title: 'Payoff link', type: 'story-link', storyLink: relation }, project.id);
  const joke = await create('artifact', { title: 'The reversing card', type: 'running-joke', runningJoke: {
    occurrenceIds: [setupBeat.id, payoff.id], escalation: 'Change the distance each time.'
  } }, project.id);
  await req('/api/ai', 'POST', { scopeId: project.id, operation: 'narrative' });
  const payload = JSON.parse(captures[0].messages[1].content);
  assert.match(payload.storyFindings[0].text, /Reveal the reverse is ordered before/);
  assert.ok(payload.creatorRecords.some(item => item.id === joke.id));
  await req(`/api/records/${payoff.id}`, 'PATCH', { version: payoff.version, changes: { story: { role: 'Payoff', order: 3 } } });
  await req('/api/ai', 'POST', { scopeId: project.id, operation: 'comedy' });
  assert.equal(JSON.parse(captures[1].messages[1].content).storyFindings, undefined);
});

test('retrospectives pin dated evidence and require approval before lessons reach later model calls', async t => {
  const { create, req, captures } = await setup(t);
  const project = await create('project', { title: 'Published diary', primaryPillar: diary });
  const pub = await create('artifact', { type: 'publication', title: 'First release',
    publication: { platform: 'YouTube', publishedAt: '2026-12-01' }
  }, project.id);
  const metrics = await create('artifact', { type: 'analytics', title: 'First week', analytics: {
    publicationId: pub.id, start: '2026-12-01', end: '2026-12-07', collectedAt: '2026-12-08', metrics: { views: 125 }
  } }, project.id);
  const input = { publicationId: pub.id, snapshotIds: [metrics.id], satisfaction: 4,
    notes: { enjoyment: 'Filming the reveal was fun.', audience: 'One early comment referred to the reveal.' } };
  const first = await req(`/api/retrospectives/${project.id}`, 'POST', input, 201);
  await req(`/api/records/${metrics.id}`, 'PATCH', { version: metrics.version, changes: {
    analytics: { ...metrics.analytics, metrics: { views: 170 } }
  } });
  const revision = await req(`/api/retrospectives/${project.id}`, 'POST', { ...input, id: first.id, version: first.version,
    notes: { ...input.notes, enjoyment: 'Filming the reveal remained my favourite part.' } }, 201);
  assert.equal(revision.retrospective.snapshots[0].version, 1);
  const review = (await req(`/api/scope/${project.id}`)).retrospectives[0];
  assert.equal(review.snapshots[0].metrics.views, 125);
  assert.deepEqual([review.snapshots[0].ageAtStart, review.snapshots[0].ageAtEnd], [0, 6]);
  const generated = await req('/api/ai', 'POST', { operation: 'retrospective', scopeId: project.id });
  assert.equal(JSON.parse(captures[0].messages[1].content).reviewedPublications[0].snapshots[0].metrics.views, 125);
  const lesson = await req(`/api/review/${generated[0].records[0]}`, 'POST', { status: 'accepted' });
  const generatedMemory = (await req('/api/workspace')).memory.find(item => item.id === lesson.acceptedArtifactId);
  assert.equal(generatedMemory.status, 'proposed');
  assert.equal(generatedMemory.origin.retrospectiveVersion, revision.version);
  await req('/api/ai', 'POST', { operation: 'comedy', scopeId: project.id });
  assert.ok(!captures[1].messages[0].content.includes(generatedMemory.body));
  await req(`/api/records/${generatedMemory.id}`, 'PATCH', { version: generatedMemory.version, changes: { status: 'approved' } });
  await req('/api/ai', 'POST', { operation: 'comedy', scopeId: project.id });
  assert.ok(captures[2].messages[0].content.includes(generatedMemory.body));
  const refreshed = await req(`/api/retrospectives/${project.id}`, 'POST', {
    ...input, id: revision.id, version: revision.version, refreshEvidence: true
  }, 201);
  assert.equal(refreshed.retrospective.snapshots[0].version, 2);
});
