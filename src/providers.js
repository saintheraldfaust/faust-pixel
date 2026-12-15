import { AppError } from './domain.js';
import { workspaceSetting } from './workspace-config.js';

const geminiModel = 'gemini-3.5-flash-lite';
const geminiEndpoint = 'https://generativelanguage.googleapis.com/v1beta/models';

export function providerType(env = process.env) {
  const requested = env.AI_PROVIDER?.trim().toLowerCase();
  if (requested) return ['gemini', 'openai'].includes(requested) ? requested : null;
  if (env.GEMINI_API_KEY?.trim() || env.GEMINI_MODEL?.trim()) return 'gemini';
  return env.OPENAI_MODEL?.trim() ? 'openai' : 'gemini';
}

export function modelProvider(env = process.env, fetcher = fetch) {
  const kind = providerType(env);
  if (kind === 'gemini') return geminiProvider(env, fetcher);
  if (kind === 'openai') return openAIProvider(env, fetcher);
  return null;
}

function assertContext(messages, env) {
  const contextTokens = Number(workspaceSetting(env, 'CONTEXT_TOKENS') || 128000);
  if (!Number.isSafeInteger(contextTokens) || contextTokens < 1) {
    throw new AppError(422, 'Set SYS_REVISE_CONTEXT_TOKENS to a positive whole number.');
  }
  const estimate = Math.ceil(Buffer.byteLength(JSON.stringify(messages)) / 2) + 4096;
  if (estimate > contextTokens) {
    throw new AppError(422, 'The selected methodology and records exceed the configured model context estimate. Use Standard mode, fewer records or a larger context model.');
  }
}

async function completeRequest(fetcher, url, options, signal, name, stream, read) {
  const timeout = AbortSignal.timeout(180_000);
  let response;
  try {
    response = await fetcher(url, {
      ...options, method: 'POST',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout
    });
  } catch {
    if (signal?.aborted) throw signal.reason;
    throw new AppError(502, `Could not reach ${name}.`);
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw new AppError(response.status === 429 ? 429 : 502,
      `${name} returned HTTP ${response.status}. Check availability, credentials and model configuration.`);
  }
  try {
    return stream ? await readCompletionStream(response, read) : read(await response.json());
  } catch (error) {
    if (signal?.aborted) throw signal.reason;
    if (error instanceof AppError) throw error;
    throw new AppError(502, `${name} did not return a readable model response.`);
  }
}

function geminiProvider(env, fetcher) {
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  const model = env.GEMINI_MODEL?.trim() || geminiModel;
  const stream = workspaceSetting(env, 'STREAM') === 'true';
  const method = stream ? 'streamGenerateContent?alt=sse' : 'generateContent';
  return {
    kind: 'gemini', label: 'Gemini', model,
    complete(messages, signal) {
      assertContext(messages, env);
      const instructions = messages.filter(message => message.role === 'system')
        .map(message => ({ text: message.content }));
      const contents = messages.filter(message => message.role !== 'system').map(message => ({
        role: message.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: message.content }]
      }));
      return completeRequest(fetcher, `${geminiEndpoint}/${encodeURIComponent(model)}:${method}`, {
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        redirect: 'error',
        body: JSON.stringify({
          contents,
          ...(instructions.length ? { systemInstruction: { parts: instructions } } : {}),
          generationConfig: { responseMimeType: 'application/json' }
        })
      }, signal, 'Gemini', stream, readGeminiResponse);
    }
  };
}

function readGeminiResponse(payload) {
  const candidate = payload.candidates?.[0];
  const parts = candidate?.content?.parts || [];
  const usage = payload.usageMetadata;
  if (payload.promptFeedback?.blockReason && !candidate) {
    throw new AppError(502, 'Gemini blocked this request. Review the selected context and edit the request.');
  }
  return {
    text: parts.filter(part => !part.thought && typeof part.text === 'string').map(part => part.text).join(''),
    finish: candidate?.finishReason?.toLowerCase(),
    usage: usage ? {
      prompt_tokens: usage.promptTokenCount, completion_tokens: usage.candidatesTokenCount,
      total_tokens: usage.totalTokenCount, reasoning_tokens: usage.thoughtsTokenCount
    } : undefined
  };
}

function openAIProvider(env, fetcher) {
  const model = env.OPENAI_MODEL?.trim();
  const apiKey = env.OPENAI_API_KEY?.trim();
  if (!model || (!apiKey && !env.OPENAI_BASE_URL)) return null;
  const base = (env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const stream = workspaceSetting(env, 'STREAM') === 'true';
  return {
    kind: 'openai', label: 'OpenAI-compatible provider', model,
    complete(messages, signal) {
      assertContext(messages, env);
      const headers = { 'Content-Type': 'application/json' };
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
      return completeRequest(fetcher, `${base}/chat/completions`, {
        headers,
        body: JSON.stringify({
          model, messages, response_format: { type: 'json_object' }, stream,
          ...(stream ? { stream_options: { include_usage: true } } : {})
        })
      }, signal, 'The model provider', stream, payload => {
        const choice = payload.choices?.[0];
        return { text: choice?.message?.content ?? choice?.delta?.content, finish: choice?.finish_reason, usage: payload.usage };
      });
    }
  };
}

async function readCompletionStream(response, read) {
  const completion = { text: '' };
  let pending = '';
  function accept(line) {
    line = line.trim();
    if (!line.startsWith('data:') || line.slice(5).trim() === '[DONE]') return;
    const event = read(JSON.parse(line.slice(5)));
    completion.text += event.text || '';
    if (event.finish) completion.finish = event.finish;
    if (event.usage) completion.usage = event.usage;
  }
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    pending += chunk;
    let lineEnd = pending.indexOf('\n');
    while (lineEnd !== -1) {
      accept(pending.slice(0, lineEnd));
      pending = pending.slice(lineEnd + 1);
      lineEnd = pending.indexOf('\n');
    }
  }
  if (pending) accept(pending);
  return completion;
}

export async function searchPublications(query, { signal, fetcher = fetch } = {}) {
  const url = new URL('https://api.crossref.org/works');
  url.searchParams.set('query.bibliographic', query);
  url.searchParams.set('rows', '8');
  url.searchParams.set('select', 'DOI,title,publisher,published');
  const timeout = AbortSignal.timeout(15_000);
  const response = await fetcher(url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  if (!response.ok) throw new AppError(502, 'Crossref is unavailable. Save a manual lead or try again.');
  const payload = await response.json();
  if (!Array.isArray(payload.message?.items)) throw new AppError(502, 'Crossref returned an unexpected response.');
  const retrievedAt = new Date().toISOString();
  return payload.message.items.filter(item => item.DOI && item.title?.[0]).map(item => ({
    title: item.title[0].slice(0, 300),
    body: [item.publisher, item.published?.['date-parts']?.[0]?.join('-'), item.DOI].filter(Boolean).join('\n'),
    url: `https://doi.org/${encodeURIComponent(item.DOI).replaceAll('%2F', '/')}`,
    status: 'metadata only', type: 'source',
    source: { provider: 'Crossref', retrievedAt, access: 'Bibliographic metadata' }
  }));
}

export async function searchCompetition(query, { key, signal, fetcher = fetch } = {}) {
  if (!key) throw new AppError(503, 'Configure a YouTube Data API key or add competing coverage manually.');
  const url = new URL('https://youtube.googleapis.com/youtube/v3/search');
  url.search = new URLSearchParams({ part: 'snippet', type: 'video', maxResults: '8', q: query, key });
  const timeout = AbortSignal.timeout(15_000);
  let response;
  try {
    response = await fetcher(url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  } catch {
    throw new AppError(502, 'YouTube search is unavailable.');
  }
  if (!response.ok) throw new AppError(502, 'YouTube search is unavailable. Check the API key and quota.');
  const payload = await response.json();
  if (!Array.isArray(payload.items)) throw new AppError(502, 'YouTube returned an unexpected response.');
  const retrievedAt = new Date().toISOString();
  return payload.items.filter(item => /^[a-zA-Z0-9_-]{11}$/.test(item.id?.videoId) && item.snippet?.title)
    .map(({ id, snippet }) => ({
      title: snippet.title.slice(0, 300),
      body: [snippet.channelTitle, snippet.publishedAt, snippet.description].filter(Boolean).join('\n').slice(0, 12000),
      url: `https://www.youtube.com/watch?v=${id.videoId}`,
      status: 'metadata only', type: 'competitor',
      source: { provider: 'YouTube Data API', retrievedAt, access: 'Video search metadata' }
    }));
}
