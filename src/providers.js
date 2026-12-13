import { AppError } from './domain.js';

export function modelProvider(env = process.env, fetcher = fetch) {
  const model = env.OPENAI_MODEL;
  const base = (env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const apiKey = env.OPENAI_API_KEY;
  if (!model || (!apiKey && !env.OPENAI_BASE_URL)) return null;
  const contextTokens = Number(env.FAUST_PIXEL_CONTEXT_TOKENS || 128000);
  const stream = env.FAUST_PIXEL_STREAM === 'true';
  return {
    model,
    async complete(messages, signal) {
      const estimatedTokens = Math.ceil(Buffer.byteLength(JSON.stringify(messages)) / 2) + 4096;
      if (estimatedTokens > contextTokens) {
        throw new AppError(422, 'The selected methodology and records exceed the configured model context estimate. Use Standard mode, fewer records or a larger context model.');
      }
      const headers = { 'Content-Type': 'application/json' };
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
      let response;
      try {
        response = await fetcher(`${base}/chat/completions`, {
          method: 'POST', headers,
          body: JSON.stringify({
            model, messages, response_format: { type: 'json_object' }, stream,
            ...(stream ? { stream_options: { include_usage: true } } : {})
          }),
          signal: AbortSignal.any([signal, AbortSignal.timeout(180_000)])
        });
      } catch (error) {
        if (signal.aborted) throw signal.reason;
        throw new AppError(502, 'Could not reach the model provider.');
      }
      if (!response.ok) {
        await response.body?.cancel();
        throw new AppError(response.status === 429 ? 429 : 502,
          `Model provider returned HTTP ${response.status}. Check availability, credentials and model configuration.`);
      }
      if (stream) return readCompletionStream(response);
      const payload = await response.json();
      return {
        text: payload.choices?.[0]?.message?.content,
        finish: payload.choices?.[0]?.finish_reason,
        usage: payload.usage
      };
    }
  };
}

async function readCompletionStream(response) {
  const completion = { text: '' };
  let pending = '';
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    pending += chunk;
    let lineEnd = pending.indexOf('\n');
    while (lineEnd !== -1) {
      const line = pending.slice(0, lineEnd).trim();
      pending = pending.slice(lineEnd + 1);
      lineEnd = pending.indexOf('\n');
      if (!line.startsWith('data:') || line.slice(5).trim() === '[DONE]') continue;
      const event = JSON.parse(line.slice(5));
      const choice = event.choices?.[0];
      completion.text += choice?.delta?.content || '';
      if (choice?.finish_reason) completion.finish = choice.finish_reason;
      if (event.usage) completion.usage = event.usage;
    }
  }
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
