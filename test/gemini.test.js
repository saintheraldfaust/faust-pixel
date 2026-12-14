import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { modelProvider } from '../src/providers.js';
import { createApplication } from '../src/server.js';

const config = { AI_PROVIDER: 'gemini', GEMINI_API_KEY: 'mock-gemini-key' };

test('a configured Gemini receives the full deep worksheet and keeps credentials off workspace responses', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'faust-pixel-gemini-'));
  const fixture = Array.from({ length: 40 }, (_, i) => {
    const id = String(i + 1).padStart(2, '0');
    return `### ${id}. Test section ${id}\n\nMethodology for adapter test ${id}.\n\n`;
  }).join('') + '## INITIAL ACTIVATION\n\nTest-only activation.\n';
  const original = await readFile(new URL('../An idiot explains worksheet.md', import.meta.url), 'utf8').catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return fixture;
  });
  const path = join(directory, 'worksheet.md');
  await writeFile(path, original);
  const env = { ...config, FAUST_PIXEL_WORKSHEET: path };
  const calls = [];
  const provider = modelProvider(env, async (url, init) => {
    calls.push({ url, ...init, payload: JSON.parse(init.body) });
    const body = calls.at(-1).payload;
    const isCheck = body.contents[0].parts[0].text === 'Check the Faust Pixel model connection.';
    return Response.json({
      candidates: [{ finishReason: 'STOP', content: { parts: [
        { text: 'Internal model reasoning.', thought: true },
        { text: JSON.stringify(isCheck ? { status: 'ok' } : {
          summary: 'Bounded research plan', suggestions: [{ type: 'experiment', title: 'Compare conditions', body: 'Use two matched trials.' }]
        }) }
      ] } }],
      usageMetadata: { promptTokenCount: 140, candidatesTokenCount: 22, totalTokenCount: 165, thoughtsTokenCount: 3 }
    });
  });
  const { server } = createApplication({ dataPath: directory, env, provider });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    const closing = once(server, 'close');
    server.close();
    await closing;
    await rm(directory, { force: true, recursive: true });
  });
  async function post(path, body) {
    const response = await fetch(base + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    const value = await response.json();
    assert.ok(response.ok, JSON.stringify(value));
    return value;
  }
  assert.deepEqual(await post('/api/ai/check', {}), { provider: 'Gemini', model: 'gemini-3.5-flash-lite' });
  assert.equal(calls[0].payload.contents.length, 1);
  assert.doesNotMatch(calls[0].body, /worksheet|creator memory/i);
  const project = await post('/api/records', { kind: 'project', data: {
    title: 'Existing explainer', primaryPillar: 'an-idiot-explains', mode: 'Deep'
  } });
  await post('/api/ai', { scopeId: project.id, operation: 'research' });
  const submitted = calls[1];
  assert.equal(submitted.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent');
  assert.equal(submitted.headers['x-goog-api-key'], config.GEMINI_API_KEY);
  assert.equal(submitted.redirect, 'error');
  assert.equal(submitted.payload.contents[0].role, 'user');
  assert.ok(submitted.payload.systemInstruction.parts[0].text.includes(original));
  assert.equal(submitted.payload.generationConfig.responseMimeType, 'application/json');
  assert.ok(!submitted.body.includes(config.GEMINI_API_KEY));
  const workspace = await (await fetch(base + '/api/workspace')).json();
  assert.equal(workspace.aiProvider, 'gemini');
  assert.equal(workspace.configuredModel, 'gemini-3.5-flash-lite');
  assert.ok(!JSON.stringify(workspace).includes(config.GEMINI_API_KEY));
  assert.equal((await fetch(base + '/.env')).status, 404);
  const state = await (await fetch(`${base}/api/scope/${project.id}`)).json();
  assert.equal(state.suggestions[0].title, 'Compare conditions');
  assert.equal(state.runs[0].trace.provider, 'gemini');
  assert.equal(state.runs[0].result.usage.total_tokens, 165);
});

test('Gemini streaming joins response parts and keeps the final finish reason and usage', async () => {
  const provider = modelProvider({ ...config, FAUST_PIXEL_STREAM: 'true', GEMINI_MODEL: 'gemini-example' }, async url => {
    assert.match(url, /gemini-example:streamGenerateContent\?alt=sse$/);
    const frames = [
      { candidates: [{ content: { parts: [{ text: '{"status":' }] } }] },
      { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '"ok"}' }] } }],
        usageMetadata: { promptTokenCount: 30, candidatesTokenCount: 5, totalTokenCount: 35 } }
    ].map(event => 'data: ' + JSON.stringify(event)).join('\n\n');
    return new Response(frames, { headers: { 'Content-Type': 'text/event-stream' } });
  });
  const result = await provider.complete([{ role: 'user', content: 'Check model.' }]);
  assert.deepEqual(JSON.parse(result.text), { status: 'ok' });
  assert.equal(result.finish, 'stop');
  assert.equal(result.usage.total_tokens, 35);
});

test('missing keys and provider errors keep Gemini credentials private', async () => {
  assert.equal(modelProvider({ AI_PROVIDER: 'gemini', GEMINI_API_KEY: '', OPENAI_MODEL: 'unused', OPENAI_API_KEY: 'unused' }), null);
  const provider = modelProvider(config, async () => Response.json({
    error: { message: 'Private third-party payload mock-gemini-key' }
  }, { status: 429 }));
  await assert.rejects(provider.complete([{ role: 'user', content: 'Check model.' }]), error =>
    error.status === 429 && /Gemini/.test(error.message) && !error.message.includes(config.GEMINI_API_KEY));
});
