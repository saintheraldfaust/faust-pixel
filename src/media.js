import { AppError, parse, title } from './domain.js';
import { sha256 } from './store.js';
import { uploadLimit } from './studio-schema.js';

export function mediaType(bytes, filename) {
  const head = bytes.subarray(0, 12);
  const ascii = head.toString('latin1');
  if (head.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'image/png';
  if (head.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))) return 'image/jpeg';
  if (/^GIF8[79]a/.test(ascii)) return 'image/gif';
  if (/^RIFF.{4}WEBP/s.test(ascii)) return 'image/webp';
  if (/^RIFF.{4}WAVE/s.test(ascii)) return 'audio/wav';
  if (ascii.startsWith('OggS')) return 'audio/ogg';
  if (ascii.startsWith('ID3') || /\.mp3$/i.test(filename) && head[0] === 255 && (head[1] & 224) === 224) {
    return 'audio/mpeg';
  }
  if (ascii.slice(4, 8) === 'ftyp') return 'video/mp4';
  if (head.subarray(0, 4).equals(Buffer.from('1a45dfa3', 'hex')) &&
    bytes.subarray(0, 4096).includes(Buffer.from('webm'))) return 'video/webm';
  if (/\.(vtt|srt)$/i.test(filename)) {
    const text = bytes.toString('utf8');
    if (bytes.equals(Buffer.from(text)) && !text.includes('\u0000')) {
      if (/^\uFEFF?WEBVTT(?:\s|$)/.test(text)) return 'text/vtt';
      if (/^\uFEFF?\s*1\s*[\r\n]+\s*\d\d:\d\d:\d\d,\d{3}\s+-->/.test(text)) return 'application/x-subrip';
    }
  }
  throw new AppError(415, 'Choose a supported PNG, JPEG, WebP, GIF, MP4, WebM, MP3, WAV, Ogg, VTT or SRT file.');
}

function requireProject(store, id) {
  const project = store.get(id);
  if (project.kind !== 'project') throw new AppError(400, 'Choose a project for the asset.');
  return project;
}

export function uploadMedia(store, projectId, filename, bytes) {
  requireProject(store, projectId);
  const name = parse(title, filename).replace(/[\/\\\u0000-\u001f\u007f]/g, '_').slice(0, 240);
  if (!bytes.length || bytes.length > uploadLimit) throw new AppError(413, 'Upload a file between 1 byte and 24 MiB.');
  const media = { name, mime: mediaType(bytes, name), size: bytes.length, hash: sha256(bytes) };
  return store.transaction(() => {
    store.db.prepare('INSERT OR IGNORE INTO media_blobs VALUES (?, ?)').run(media.hash, bytes);
    return store.create('artifact', projectId, { type: 'asset', title: name, media, includeInAI: false });
  });
}

export function library(store) {
  const seen = new Set();
  return store.db.prepare("SELECT id FROM records WHERE kind = 'artifact' AND json_extract(data, '$.media.hash') IS NOT NULL ORDER BY created_at")
    .all().map(({ id }) => store.get(id)).filter(item => {
      if (seen.has(item.media.hash)) return false;
      seen.add(item.media.hash);
      return true;
    });
}

export function reuseMedia(store, projectId, id) {
  requireProject(store, projectId);
  const asset = store.get(id);
  if (asset.type !== 'asset' || !asset.media) throw new AppError(400, 'Choose an uploaded asset.');
  return store.transaction(() => {
    const existing = store.list('artifact', projectId).find(item => item.media?.hash === asset.media.hash);
    return existing || store.create('artifact', projectId, {
      type: 'asset', title: asset.title, body: asset.body, media: asset.media,
      assetDetails: asset.assetDetails, relatedIds: [asset.id], includeInAI: false
    });
  });
}

function byteRange(header, size) {
  if (!header) return { start: 0, end: size - 1 };
  const range = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!range || (!range[1] && !range[2])) return null;
  const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
  const end = range[1] && range[2] ? Math.min(size - 1, Number(range[2])) : size - 1;
  return Number.isSafeInteger(start) && Number.isSafeInteger(end) && start <= end && start < size ? { start, end } : null;
}

export function serveMedia(store, id, req, res) {
  const asset = store.get(id);
  if (asset.type !== 'asset' || !asset.media) throw new AppError(404, 'File not found.');
  const { size, name, mime, hash } = asset.media;
  const range = byteRange(req.headers.range, size);
  if (!range) {
    res.writeHead(416, { 'Content-Range': `bytes */${size}` });
    return res.end();
  }
  const { start, end } = range;
  const length = end - start + 1;
  const blob = store.db.prepare('SELECT substr(bytes, ?, ?) AS bytes FROM media_blobs WHERE hash = ?')
    .get(start + 1, req.method === 'HEAD' ? 0 : length, hash);
  if (!blob) throw new AppError(404, 'File not found.');
  const filename = encodeURIComponent(name.toWellFormed()).replace(/['()*]/g, char =>
    `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  const playable = /^(image|video|audio)\//.test(mime);
  res.writeHead(req.headers.range ? 206 : 200, {
    'Content-Type': mime, 'Content-Length': length, 'Accept-Ranges': 'bytes',
    'Content-Disposition': `${playable ? 'inline' : 'attachment'}; filename*=UTF-8''${filename}`,
    ...(req.headers.range ? { 'Content-Range': `bytes ${start}-${end}/${size}` } : {})
  });
  res.end(req.method === 'HEAD' ? undefined : blob.bytes);
}
