import { e, badge, optionList, button, link, field, textarea, select, excerpt } from './ui.js';

const fileUrl = asset => `/api/media/${asset.id}/file`;
const numbered = (name, title, value, extra = '') =>
  field(name, title, value ?? '', `type="number" min="0" ${extra}`);
const choice = (records, selected, label) =>
  optionList([['', label], ...records.map(item => [item.id, item.title])], selected);
const byType = (records, type) => records.filter(item => item.type === type);
const setupNames = ['Standing A-roll', 'Seated A-roll', 'Overhead', 'Environmental B-roll',
  'Screen recording', 'Archival', 'Additional insert'];

export function orderScenes(records) {
  return [...records].sort((a, b) => (a.production?.order ?? Infinity) - (b.production?.order ?? Infinity) ||
    a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

function assetPreview(asset) {
  if (!asset?.media) return '';
  const { mime } = asset.media;
  const url = fileUrl(asset);
  if (mime.startsWith('image/')) return `<img class="media-preview" src="${url}" alt="${e(asset.title)}" loading="lazy">`;
  if (mime.startsWith('video/')) return `<video class="media-preview" src="${url}" controls preload="none" aria-label="${e(asset.title)}"></video>`;
  if (mime.startsWith('audio/')) return `<audio src="${url}" controls preload="none" aria-label="${e(asset.title)}"></audio>`;
  return link(url, 'Download subtitle file');
}

export function assetPicker(records) {
  const local = new Set(records.filter(item => item.media).map(item => item.media.hash));
  return `<section class="card"><h2>Media library</h2>
    <form data-form="upload-media">
      <label class="field">Local media file<input type="file" name="file" required
        accept="image/png,image/jpeg,image/gif,image/webp,video/mp4,video/webm,audio/mpeg,audio/wav,audio/ogg,.vtt,.srt"></label>
      <small>Images, preview clips, audio and subtitles up to 24 MiB.</small>
      <div><button>Upload asset</button> ${button('open-media-library', 'Reuse an asset', '', 'quiet')}</div>
    </form>
    <div id="media-library" data-local="${e([...local].join(','))}"></div>
  </section>`;
}

export function reusableAssets(items) {
  return items.length ? `<form class="section" data-form="reuse-media">${select('assetId', 'Saved asset',
    optionList(items.map(item => [item.id, item.title])))}<div><button>Add to this project</button></div></form>` :
    '<p class="muted">All uploaded assets are already available in this project.</p>';
}

export function studioFields(item, records) {
  const assets = byType(records, 'asset');
  if (item.type === 'asset') {
    const details = item.assetDetails || {};
    return `<fieldset><legend>Asset details</legend><div class="grid">
      ${field('tags', 'Tags', details.tags)}
      ${field('credit', 'Source or credit', details.credit)}
      ${field('localReference', 'Local file location', details.localReference)}
      ${select('permission', 'Permission', optionList(['Unknown', 'Creator-owned', 'Licensed', 'Permission on file'], details.permission))}
      ${field('license', 'Licence or permission details', details.license)}
      </div></fieldset>`;
  }
  if (item.type === 'publication') {
    const pub = item.publication || {};
    return `<fieldset><legend>Publication details</legend><div class="grid">
      ${field('platform', 'Platform', pub.platform, 'placeholder="YouTube"')}
      ${field('publishedAt', 'Published on', pub.publishedAt, 'type="date"')}
      ${numbered('publicationDuration', 'Duration (seconds)', pub.duration, 'step="0.1"')}
      ${numbered('productionHours', 'Production hours', pub.productionHours, 'step="0.1"')}
      ${select('satisfaction', 'Creator satisfaction', optionList([['', 'Choose a rating'], ...[1, 2, 3, 4, 5].map(value => [String(value), `${value} out of 5`])], pub.satisfaction?.toString()))}
      ${select('thumbnailId', 'Thumbnail', choice(assets, pub.thumbnailId, 'Choose an asset'))}
      ${field('techniques', 'Techniques tested', pub.techniques)}
      </div></fieldset>`;
  }
  if (!['shot', 'script', 'cue', 'edit'].includes(item.type)) return '';
  const values = item.production || {};
  const script = item.type === 'script';
  return `<details><summary>${script ? 'Scene order and timing' : 'Shot and timing details'}</summary>
    <div class="grid">
    ${script ? '' : select('sceneId', 'Script scene', choice(orderScenes(byType(records, 'script')), values.sceneId, 'Unassigned'))}
    ${select('assetId', 'Visual reference', choice(assets, values.assetId, 'Choose an asset'))}
    ${numbered('order', script ? 'Scene order' : 'Shot order', values.order)}
    ${numbered('start', 'Start (seconds)', values.start, 'step="0.1"')}
    ${numbered('duration', 'Estimated duration (seconds)', values.duration, 'step="0.1"')}
    ${script ? '' : `
      ${field('setup', 'Camera setup', values.setup, 'list="camera-setups"')}
      ${field('framing', 'Framing and angle', values.framing)}
      ${field('location', 'Location', values.location)}
      ${field('lighting', 'Lighting', values.lighting)}
      ${field('props', 'Props', values.props)}
      ${field('sound', 'Audio and timing cues', values.sound)}
      ${select('priority', 'Priority', optionList(['Optional', 'Normal', 'Essential'], values.priority || 'Normal'))}
      ${select('progress', 'Status', optionList(['Planned', 'Ready', 'Captured', 'In cut'], values.progress))}
    `}</div></details>`;
}

const numberOrNull = value => value ? Number(value) : null;
export function studioChanges(values, type) {
  if (type === 'asset') return { assetDetails: {
    tags: values.tags, credit: values.credit, permission: values.permission, license: values.license,
    localReference: values.localReference
  } };
  if (type === 'publication') return { publication: values.platform ? {
    platform: values.platform, publishedAt: values.publishedAt || null,
    duration: numberOrNull(values.publicationDuration), productionHours: numberOrNull(values.productionHours),
    satisfaction: numberOrNull(values.satisfaction), thumbnailId: values.thumbnailId || null,
    techniques: values.techniques
  } : null };
  if (['script', 'shot', 'cue', 'edit'].includes(type)) return { production: {
    sceneId: values.sceneId || null, assetId: values.assetId || null,
    order: numberOrNull(values.order), start: numberOrNull(values.start), duration: numberOrNull(values.duration),
    setup: values.setup, framing: values.framing, location: values.location, lighting: values.lighting,
    props: values.props, sound: values.sound, priority: values.priority, progress: values.progress
  } };
  return {};
}

export function mediaRecord(item) {
  return item.media ? `${assetPreview(item)}
    <p>${link(fileUrl(item), item.media.name, 'muted')} · <small>${Math.ceil(item.media.size / 1024)} KiB</small></p>` : '';
}

export function timecode(seconds) {
  if (seconds == null) return '—';
  const minutes = Math.floor(seconds / 60);
  const remainder = Math.round((seconds % 60) * 10) / 10;
  if (remainder === 60) return `${minutes + 1}:00`;
  return `${minutes}:${String(remainder).padStart(remainder < 10 && remainder % 1 ? 4 : 2, '0')}`;
}

function sceneTimings(items) {
  let cursor = 0;
  return orderScenes(items).map(item => {
    const { start: plannedStart, duration } = item.production || {};
    const start = plannedStart ?? cursor;
    const end = start == null || duration == null ? null : start + duration;
    const difference = start != null && cursor != null ? Math.round((start - cursor) * 10) / 10 : 0;
    cursor = end;
    return { item, start, end, duration, difference };
  });
}

export function productionStudio(tab, project, records) {
  const scenes = byType(records, 'script');
  const assets = new Map(byType(records, 'asset').map(item => [item.id, item]));
  const shots = orderScenes(records.filter(item => ['shot', 'cue', 'edit'].includes(item.type)));
  const scenePath = `#project/${project.id}/script`;
  const productionPath = `#project/${project.id}/production`;
  const links = `<div class="row">${link(productionPath, 'Production records')}
    ${link(`#project/${project.id}/storyboard`, 'Storyboard')}${link(`#project/${project.id}/timeline`, 'Timeline')}</div>`;
  if (tab === 'production') return `${links}
    <datalist id="camera-setups">${setupNames.map(name => `<option value="${e(name)}">`).join('')}</datalist>
    ${assetPicker(records)}`;
  const timings = sceneTimings(scenes);
  const total = timings.reduce((end, row) => Math.max(end, row.end ?? 0), 0);
  if (!scenes.length && !shots.length) return `${links}<section class="card"><h2>${e(tab === 'storyboard' ? 'Storyboard' : 'Timeline')}</h2>
    <p>Add a script section or shot to begin.</p>${link(scenePath, 'Open script')}</section>`;
  const describeShot = shot => `<li><strong>${e(shot.title)}</strong>
    ${shot.production?.setup ? `<small> · ${e(shot.production.setup)}</small>` : ''}
    ${shot.body ? `<div class="prose">${e(shot.body)}</div>` : ''}</li>`;
  if (tab === 'timeline') return `${links}<section class="card"><h2>Timeline</h2>
    <p><small>${total ? `Estimated through ${timecode(total)}.` : 'Enter scene durations to calculate timing.'}
      ${timings.some(row => row.end === null) ? 'Some durations or starts are missing.' : ''}</small></p>
    <div class="stack">${timings.map(({ item, start, end, duration, difference }) => `<article class="record timeline-row">
      <div><h3>${e(item.title)}</h3><small>${timecode(start)}–${timecode(end)}
        ${difference ? ` · ${e(timecode(Math.abs(difference)))} ${difference > 0 ? 'gap' : 'overlap'}` : ''}</small>
        ${total && start != null && end != null && end > start ? `<div class="timeline-track" aria-hidden="true"><span
          data-timeline-start="${Math.round(start / total * 100)}" data-timeline-end="${Math.round(end / total * 100)}"></span></div>` : ''}
        <ul>${shots.filter(shot => shot.production?.sceneId === item.id).map(describeShot).join('')}</ul></div>
      <form data-form="scene-timing" data-id="${item.id}" data-version="${item.version}">
        <div class="row">${numbered('order', 'Order', item.production?.order)}
        ${numbered('start', 'Start (s)', item.production?.start, 'step="0.1"')}
        ${numbered('duration', 'Duration (s)', duration, 'step="0.1"')}</div>
        <div><button>Save timing</button></div></form>
    </article>`).join('')}</div></section>${filmingView(shots)}`;
  return `${links}<section class="card"><h2>Storyboard</h2><div class="grid">${timings.map(({ item, start, end }) => {
    const sceneShots = shots.filter(shot => shot.production?.sceneId === item.id);
    const selected = assets.get(item.production?.assetId || sceneShots.find(shot => shot.production?.assetId)?.production.assetId);
    return `<article class="card storyboard-scene">${selected ? assetPreview(selected) : ''}
      <p><small>${timecode(start)}–${timecode(end)}</small></p>
      <h3>${e(item.title)}</h3><p class="prose">${e(excerpt(item.body, 250))}</p>
      ${sceneShots.length ? `<ul>${sceneShots.map(describeShot).join('')}</ul>` : ''}
      <details><summary>Add a shot</summary><form data-form="storyboard-shot" data-scene="${item.id}">
        ${field('title', 'Shot name', '', 'required')}${textarea('body', 'Action or direction')}
        ${select('assetId', 'Visual reference', choice([...assets.values()], '', 'Choose an asset'))}
        <div><button>Add shot</button></div></form></details></article>`;
  }).join('')}</div></section>${filmingView(shots)}`;
}

function filmingView(shots) {
  const groups = Map.groupBy(shots, item => item.production?.setup || 'Unassigned setup');
  if (!groups.size) return '';
  return `<section class="card"><h2>Filming by setup</h2>${[...groups].map(([setup, records]) =>
    `<details class="record"><summary>${e(setup)} <small>${records.length} records</small></summary>
      ${records.map(item => `<div class="record"><strong>${e(item.title)}</strong>
        ${badge(item.production?.progress || 'Planned')}
        <p class="prose">${e(item.body)}</p><small>${e([item.production?.framing, item.production?.location,
          item.production?.lighting, item.production?.props, item.production?.sound].filter(Boolean).join(' · '))}</small></div>`).join('')}
    </details>`).join('')}</section>`;
}

export function analyticsPanel(records, metrics, youtubeConfigured) {
  const publications = byType(records, 'publication');
  const snapshots = byType(records, 'analytics').filter(item => item.analytics);
  if (!publications.length) return '<section class="card"><h2>Audience analytics</h2><p>Add a publication record to enter metrics or import a report.</p></section>';
  const publicationsList = optionList(publications.map(item => [item.id, item.title]));
  return `<section class="card"><h2>Audience analytics</h2>
    <details class="record"><summary>Import analytics CSV</summary><form data-form="analytics-csv">
      ${select('publicationId', 'Publication', publicationsList)}
      <label class="field">Analytics CSV<input type="file" name="csv" accept=".csv,text/csv" required></label>
      <div class="grid">${field('start', 'Default reporting start', '', 'type="date"')}
      ${field('end', 'Default reporting end', '', 'type="date"')}
      ${field('collectedAt', 'Collected on', '', 'type="date" required')}</div>
      <div class="row"><button>Import analytics</button>${button('analytics-template', 'Download CSV template', '', 'quiet')}</div>
    </form></details>
    ${youtubeConfigured ? `<details class="record"><summary>Retrieve YouTube Analytics</summary><form data-form="analytics-youtube">
      ${select('publicationId', 'Publication', publicationsList)}
      <div class="grid">${field('start', 'Reporting start', '', 'type="date" required')}
      ${field('end', 'Reporting end', '', 'type="date" required')}${field('collectedAt', 'Collected on', '', 'type="date" required')}</div>
      <div><button>Fetch daily report</button></div></form></details>` : ''}
    <details class="record"><summary>Enter a snapshot</summary><form data-form="analytics-manual">
      ${select('publicationId', 'Publication', publicationsList)}
      <div class="grid">${field('start', 'Reporting start', '', 'type="date" required')}
      ${field('end', 'Reporting end', '', 'type="date" required')}${field('collectedAt', 'Collected on', '', 'type="date" required')}
      ${field('segment', 'Segment or traffic source')}</div>
      <div class="grid">${Object.entries(metrics).map(([key, name]) => field(key, name, '', 'type="number" step="any"')).join('')}</div>
      <div><button>Save snapshot</button></div>
    </form></details>
    ${snapshots.map(({ analytics }) => `<div class="record">
      <h3>${e(publications.find(item => item.id === analytics.publicationId)?.title)}</h3>
      <p><small>${e(analytics.start)} to ${e(analytics.end)} · Collected ${e(analytics.collectedAt)}
        ${analytics.origin ? ` · ${e({ manual: 'Manual entry', csv: 'CSV import', youtube: 'YouTube Analytics' }[analytics.origin])}` : ''}
        ${analytics.segment ? ` · ${e(analytics.segment)}` : ''}</small></p>
      <dl class="metrics">${Object.entries(analytics.metrics).map(([key, value]) =>
        `<div><dt>${e(metrics[key])}</dt><dd>${e(value.toLocaleString())}</dd></div>`).join('')}</dl>
    </div>`).join('')}</section>`;
}

export function evidencePanel(item, records, relations) {
  if (item.type === 'source') return `<details class="record"><summary>Source text${item.textAccess ? ' · saved' : ''}</summary>
    ${item.textAccess ? `<p><small>${e(item.textAccess.provenance === 'arxiv-html' ? 'arXiv HTML article' : 'Creator-provided text')}
      · ${e(item.textAccess.retrievedAt.slice(0, 10))}</small></p>
    ${button('view-source-text', 'Load saved text', item.id, 'quiet')}` : ''}
    <form data-form="source-text" data-id="${item.id}" data-version="${item.version}">
      ${textarea('text', 'Text from an accessed source', '', 'maxlength="500000" required')}
      <div><button>Save source text</button></div></form>
    <form data-form="arxiv" data-id="${item.id}" data-version="${item.version}">
      ${field('paper', 'arXiv identifier or paper URL', item.url?.startsWith('https://arxiv.org/') ? item.url : '', 'required')}
      <div><button>Retrieve arXiv HTML</button></div></form></details>`;
  if (item.type !== 'claim') return '';
  const sources = records.filter(record => record.type === 'source' && record.textAccess);
  return `<section class="record"><h3>Claim evidence</h3>
    ${(item.evidence || []).map((entry, index) => `<div class="record">
      <strong>${e(records.find(source => source.id === entry.sourceId)?.title || 'Source')}</strong>
      ${badge(entry.relation)} <small>Revision ${entry.sourceVersion} ${e(entry.locator)}</small>
      <blockquote class="prose">${e(entry.quote)}</blockquote>
      ${button('view-evidence-revision', 'View source revision', `${item.id}/${index}`, 'quiet')}
      ${button('remove-evidence', 'Remove link', `${item.id}/${item.version}/${index}`, 'quiet')}
      <div data-quote="${item.id}/${index}"></div></div>`).join('')}
    ${sources.length ? `<form data-form="link-evidence" data-id="${item.id}" data-version="${item.version}">
      ${select('sourceId', 'Source with saved text', optionList(sources.map(source => [source.id, source.title])))}
      ${select('relation', 'Relationship to claim', optionList(relations))}
      ${textarea('quote', 'Exact passage', '', 'required maxlength="2000"')}
      ${field('locator', 'Page, section or other locator')}
      <div><button>Verify passage and link</button></div></form>` :
      '<p class="muted">Save text on a source record to link an exact passage.</p>'}</section>`;
}
