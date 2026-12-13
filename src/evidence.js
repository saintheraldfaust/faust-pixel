import { parse as parseDocument } from 'parse5';
import { z } from 'zod';
import { AppError, parse } from './domain.js';
import { evidenceSchema, sourceTextLimit, sourceTextSchema } from './studio-schema.js';

const omitted = new Set(['script', 'style', 'nav', 'footer']);
const blocks = new Set(['h1', 'h2', 'h3', 'h4', 'figcaption', 'p']);
const hasClass = (node, className) =>
  node.attrs?.find(attribute => attribute.name === 'class')?.value.split(/\s+/).includes(className);

function visitNodes(root, visitor) {
  const stack = [root];
  while (stack.length) {
    const node = stack.pop();
    if (omitted.has(node.tagName) || visitor(node) === false) continue;
    const children = node.childNodes || [];
    for (let index = children.length - 1; index >= 0; index--) stack.push(children[index]);
  }
}

function articleText(html) {
  const document = parseDocument(html, { scriptingEnabled: false });
  let article;
  visitNodes(document, node => {
    if (node.tagName === 'article') {
      if (!article || hasClass(node, 'ltx_document')) article = node;
      return false;
    }
  });
  if (!article) return '';
  const paragraphs = [];
  visitNodes(article, node => {
    if (!blocks.has(node.tagName) && !hasClass(node, 'ltx_p')) return;
    const text = [];
    visitNodes(node, child => {
      if (child.nodeName === '#text') text.push(child.value);
    });
    const paragraph = text.join('').replace(/\s+/g, ' ').trim();
    if (paragraph) paragraphs.push(paragraph);
    return false;
  });
  return paragraphs.join('\n\n');
}

export async function fetchArxivText(value, { signal, fetcher = fetch } = {}) {
  let identifier;
  if (/^\d{4}\.\d{4,5}(v[1-9]\d*)?$/.test(value)) identifier = value;
  else {
    try {
      const url = new URL(value);
      if (url.hostname === 'arxiv.org' && url.protocol === 'https:') {
        identifier = /^\/(?:abs|html|pdf)\/(\d{4}\.\d{4,5}(?:v[1-9]\d*)?)(?:\.pdf)?\/?$/.exec(url.pathname)?.[1];
      }
    } catch {
      // Invalid input is handled below.
    }
  }
  if (!identifier) throw new AppError(400, 'Enter a modern arXiv identifier or an arxiv.org paper URL.');
  const url = `https://arxiv.org/html/${identifier}`;
  const timeout = AbortSignal.timeout(18_000);
  let response;
  try {
    response = await fetcher(url, { redirect: 'manual', signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
    const redirect = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && redirect) {
      const resolved = new URL(redirect, url);
      const versioned = new RegExp(`^/html/${identifier.replace('.', '\\.')}v[1-9]\\d*/?$`);
      if (resolved.origin === 'https://arxiv.org' && versioned.test(resolved.pathname)) {
        await response.body?.cancel();
        response = await fetcher(resolved.href, {
          redirect: 'error', signal: signal ? AbortSignal.any([signal, timeout]) : timeout
        });
      }
    }
  } catch {
    throw new AppError(502, 'Could not reach arXiv. You can attach text from a copy you accessed.');
  }
  if (!response.ok || !response.headers.get('content-type')?.startsWith('text/html')) {
    await response.body?.cancel();
    throw new AppError(response.status === 404 ? 404 : 502, 'No arXiv HTML article was retrieved.');
  }
  const chunks = [];
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.byteLength;
    if (bytes > 6_000_000) throw new AppError(413, 'The HTML article exceeds the import limit.');
    chunks.push(chunk);
  }
  const text = articleText(Buffer.concat(chunks).toString('utf8'));
  if (text.length < 100) throw new AppError(422, 'The retrieved article has insufficient extractable text.');
  if (text.length > sourceTextLimit) throw new AppError(413, 'The article text exceeds the import limit. Attach the relevant sections instead.');
  return { text, provenance: 'arxiv-html', url: response.url || url, retrievedAt: new Date().toISOString() };
}

export function saveSourceText(store, id, text, version) {
  const source = store.get(id);
  if (source.type !== 'source') throw new AppError(400, 'Choose a research source.');
  return store.transaction(() => store.update(id, {
    sourceText: parse(sourceTextSchema, text), status: 'accessed'
  }, version));
}

export function linkEvidence(store, id, value) {
  const { version, ...input } = parse(evidenceSchema.extend({ version: z.number().int().positive() }), value);
  const claim = store.get(id);
  if (claim.type !== 'claim') throw new AppError(400, 'Choose a research claim.');
  const source = store.artifacts(store.get(claim.scopeId)).find(item => item.id === input.sourceId && item.type === 'source');
  if (!source) throw new AppError(400, 'Choose a source available in this workspace.');
  const revision = store.revision(source.id, input.sourceVersion);
  if (!revision.sourceText?.text.includes(input.quote)) {
    throw new AppError(422, 'The passage must match exact text in the selected source revision.');
  }
  const evidence = claim.evidence || [];
  if (evidence.some(link => JSON.stringify(link) === JSON.stringify(input))) return claim;
  return store.transaction(() => store.update(id, { evidence: [...evidence, input] }, version));
}
