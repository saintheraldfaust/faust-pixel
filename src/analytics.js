import { parse as parseCsv } from 'csv-parse/sync';
import { AppError, parse } from './domain.js';
import { analyticsMetrics, analyticsSchema } from './studio-schema.js';

const headers = new Map(Object.entries(analyticsMetrics).flatMap(([key, name]) =>
  [[key.toLowerCase(), key], [name.toLowerCase(), key]]));
headers.set('average view duration', 'avgViewDuration');
headers.set('impressions click-through rate', 'ctr');
headers.set('average percentage viewed', 'avgPercentViewed');

function metricValue(name, input) {
  const value = input.trim();
  if (name === 'avgViewDuration' && /^\d+:\d{2}(:\d{2})?$/.test(value)) {
    return value.split(':').reduce((total, part) => total * 60 + Number(part), 0);
  }
  const number = value.replace(/%$/, '').replace(/,(?=\d{3}(\D|$))/g, '');
  if (!/^-?\d+(\.\d+)?$/.test(number)) throw new Error(`Invalid value for ${analyticsMetrics[name]}.`);
  return Number(number);
}

function loadRows(csv, options) {
  let rows;
  try {
    rows = parseCsv(csv, {
      bom: true, skip_empty_lines: true, trim: true, columns: row => {
        const columns = row.map(value => value.toLowerCase());
        if (new Set(columns).size !== columns.length) throw new Error('The CSV has duplicate column names.');
        return columns;
      },
      max_record_size: 20_000
    });
  } catch (error) {
    throw new AppError(400, `Unable to read analytics CSV. ${error.message}`);
  }
  if (!rows.length || rows.length > 3000) throw new AppError(400, 'Import a CSV containing 1–3,000 analytics rows.');
  const ignored = rows.filter(row => row.date?.toLowerCase() === 'total').length;
  const snapshots = rows.flatMap((row, index) => {
    if (row.date?.toLowerCase() === 'total') return [];
    try {
      const metrics = {};
      for (const [header, input] of Object.entries(row)) {
        const name = headers.get(header);
        if (name && input && !['—', '-'].includes(input)) metrics[name] = metricValue(name, input);
      }
      return [parse(analyticsSchema, {
        publicationId: options.publicationId, metrics, origin: 'csv',
        start: row.start_date || row.date || options.start,
        end: row.end_date || row.date || options.end,
        collectedAt: row.collected_at || options.collectedAt,
        segment: row.segment || row['traffic source'] || ''
      })];
    } catch (error) {
      throw new AppError(400, `Analytics CSV row ${index + 2}. ${error.message}`);
    }
  });
  if (!snapshots.length) throw new AppError(400, 'No dated analytics rows were found.');
  return { snapshots, ignored };
}

const snapshotKey = ({ publicationId, start, end, collectedAt, segment }) =>
  JSON.stringify([publicationId, start, end, collectedAt, segment]);

export function importAnalytics(store, project, csv, options) {
  const { snapshots, ignored } = loadRows(csv, options);
  return saveAnalytics(store, project, snapshots, ignored);
}

export function saveAnalytics(store, project, snapshots, ignored = 0) {
  const publication = store.get(snapshots[0].publicationId);
  if (project.kind !== 'project' || publication.type !== 'publication' || publication.scopeId !== project.id) {
    throw new AppError(400, 'Choose a publication from this project.');
  }
  if (new Set(snapshots.map(snapshotKey)).size !== snapshots.length) {
    throw new AppError(400, 'The CSV has duplicate rows for the same publication, reporting window, collection date and segment.');
  }
  return store.transaction(() => {
    const saved = store.list('artifact', project.id).filter(item => item.type === 'analytics' && item.analytics);
    const existing = new Map(saved.map(item => [snapshotKey(item.analytics), item]));
    const count = { created: 0, updated: 0, unchanged: 0, ignored };
    for (const analytics of snapshots) {
      const key = snapshotKey(analytics);
      const before = existing.get(key);
      if (!before) {
        store.create('artifact', project.id, {
          title: `Audience snapshot · ${analytics.start} to ${analytics.end}`, type: 'analytics',
          status: 'observed', analytics, relatedIds: [publication.id]
        });
        count.created++;
      } else if (JSON.stringify(before.analytics) !== JSON.stringify(analytics)) {
        store.update(before.id, { analytics }, before.version);
        count.updated++;
      } else {
        count.unchanged++;
      }
    }
    return count;
  });
}

const youtubeMetrics = {
  views: 'views', estimatedMinutesWatched: 'watchHours', averageViewDuration: 'avgViewDuration',
  averageViewPercentage: 'avgPercentViewed', likes: 'likes', comments: 'comments',
  shares: 'shares', subscribersGained: 'subscribers'
};

function youtubeId(value) {
  try {
    const url = new URL(value);
    const id = url.hostname === 'youtu.be' ? url.pathname.slice(1) :
      ['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(url.hostname)
        ? url.searchParams.get('v') || url.pathname.match(/^\/(?:shorts|live)\/([^/]+)$/)?.[1] : null;
    if (/^[\w-]{11}$/.test(id || '')) return id;
  } catch {
    // Report the required URL below.
  }
  throw new AppError(400, 'Save a YouTube video or Shorts URL on the publication first.');
}

export async function fetchYouTubeAnalytics(publication, { start, end, collectedAt },
  { token, signal, fetcher = fetch }) {
  if (!token) throw new AppError(503, 'Configure a read-only YouTube Analytics access token or import a CSV report.');
  if (start > end || end > collectedAt || Date.parse(end) - Date.parse(start) > 365 * 86_400_000) {
    throw new AppError(400, 'Choose a reporting window of up to 366 days ending on or before the collection date.');
  }
  const url = new URL('https://youtubeanalytics.googleapis.com/v2/reports');
  url.search = new URLSearchParams({
    ids: 'channel==MINE', startDate: start, endDate: end,
    dimensions: 'day', filters: `video==${youtubeId(publication.url)}`,
    metrics: Object.keys(youtubeMetrics).join(','), sort: 'day'
  });
  const timeout = AbortSignal.timeout(18_000);
  let response;
  try {
    response = await fetcher(url, {
      headers: { Authorization: `Bearer ${token}` }, redirect: 'error',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout
    });
  } catch {
    throw new AppError(502, 'Could not reach YouTube Analytics.');
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw new AppError(502, `YouTube Analytics returned HTTP ${response.status}. Check token scopes and channel access.`);
  }
  const data = await response.json();
  if (!Array.isArray(data.columnHeaders) || (data.rows != null && !Array.isArray(data.rows))) {
    throw new AppError(502, 'YouTube Analytics returned an unexpected report.');
  }
  return (data.rows || []).map(row => {
    const values = Object.fromEntries(data.columnHeaders.map((column, index) => [column.name, row[index]]));
    const metrics = Object.fromEntries(Object.entries(youtubeMetrics)
      .filter(([name]) => values[name] != null)
      .map(([name, key]) => [key, name === 'estimatedMinutesWatched' ? values[name] / 60 : values[name]]));
    if (values.day < start || values.day > end) throw new AppError(502, 'YouTube Analytics returned data outside the requested window.');
    return parse(analyticsSchema, {
      publicationId: publication.id, start: values.day, end: values.day, collectedAt, metrics, origin: 'youtube'
    });
  });
}
