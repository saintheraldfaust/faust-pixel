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

async function setup(t, { missing = false, providerError = false, contextTokens } = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'faust-pixel-test-'));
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
    const response = discovery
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
    env: {
      FAUST_PIXEL_WORKSHEET: worksheet,
      OPENAI_BASE_URL: providerURL,
      OPENAI_MODEL: 'test-model',
      FAUST_PIXEL_CONTEXT_TOKENS: contextTokens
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
  const second = await setup(t);
  const corrupted = structuredClone(backup);
  corrupted.tables.document_revisions[0].content += '\nUnexpected content';
  await second.req('/api/backup', 'POST', corrupted, 400);
  await second.req('/api/backup', 'POST', backup);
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
