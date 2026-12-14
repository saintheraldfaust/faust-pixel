import { badge, button, checkbox, e, excerpt, field, link, optionList, select, textarea } from './ui.js';

const optional = title => ['', title];
const operationLabel = value => value[0].toUpperCase() + value.slice(1);

function timecode(seconds) {
  if (seconds == null) return '';
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const rest = Math.floor(seconds) % 60;
  const fraction = String(seconds).split('.')[1];
  return [hours || null, hours ? String(minutes).padStart(2, '0') : minutes, String(rest).padStart(2, '0')]
    .filter(value => value != null).join(':') + (fraction ? `.${fraction}` : '');
}

export function libraryTimestamp(value) {
  const text = value.trim();
  if (!text) return null;
  if (/^\d+(\.\d+)?$/.test(text)) return Number(text);
  if (/^(\d+:)?\d{1,2}:[0-5]\d(\.\d+)?$/.test(text)) {
    return text.split(':').reduce((total, item) => total * 60 + Number(item), 0);
  }
  throw new Error('Enter a time in seconds, mm:ss or hh:mm:ss.');
}

function libraryForm(item, workspace) {
  const technique = item?.type === 'technique';
  return `<form data-form="library-entry" data-id="${item?.id || ''}" data-version="${item?.version || ''}">
    <input type="hidden" name="type" value="${technique ? 'technique' : 'reference'}">
    ${field('title', 'Title', item?.title, 'required maxlength="300"')}
    ${field('url', 'Reference URL', item?.url, 'type="url"')}
    ${field('credit', 'Creator or bibliographic credit', item?.reference?.credit || item?.technique?.credit)}
    ${technique ? `<fieldset><legend>Relevant activities</legend><div class="row">${workspace.techniqueOperations
      .map(operation => checkbox('operations', operationLabel(operation), operation, item?.technique?.operations.includes(operation))).join('')}</div></fieldset>
      ${select('referenceId', 'Derived from', optionList([optional('Choose a saved reference'),
        ...workspace.libraryEntries.filter(entry => entry.type === 'reference').map(entry => [entry.id, entry.title])], item?.technique?.referenceId))}
      ${textarea('exercise', 'Practice exercise', item?.technique?.exercise)}` :
      `<div class="grid">${select('format', 'Reference format', optionList(workspace.referenceFormats, item?.reference?.format || 'Other'))}
        ${select('access', 'Material studied', optionList(workspace.referenceAccess, item?.reference?.access))}
        ${field('tags', 'Tags, separated by commas', item?.reference?.tags.join(', '))}</div>`}
    ${textarea('body', technique ? 'Technique' : 'Study notes', item?.body)}
    <div>${checkbox('includeInAI', 'Allow this entry in AI context when linked to a workspace', 'yes', item?.includeInAI)}</div>
    <div><button>${item?.id ? 'Save revision' : technique ? 'Save technique' : 'Save reference'}</button></div>
  </form>`;
}

export function libraryEntryData(values, form) {
  return {
    title: values.title, type: values.type, body: values.body, url: values.url || null,
    includeInAI: form.has('includeInAI'),
    ...(values.type === 'technique' ? { technique: {
      operations: form.getAll('operations'), referenceId: values.referenceId || null, exercise: values.exercise, credit: values.credit
    } } : { reference: {
      format: values.format, access: values.access, credit: values.credit,
      tags: [...new Set(values.tags.split(',').map(value => value.trim()).filter(Boolean))]
    } })
  };
}

function notesForm(note, workspace) {
  return `<form data-form="reference-annotation" data-id="${note?.id || ''}" data-version="${note?.version || ''}">
    ${field('title', 'Observation', note?.title, 'required maxlength="300"')}
    <div class="grid">${select('kind', 'Outline beat', optionList(workspace.outlineKinds, note?.outline?.kind || 'Observation'))}
      ${field('at', 'Start timestamp', timecode(note?.outline?.at), 'placeholder="02:14"')}
      ${field('end', 'End timestamp', timecode(note?.outline?.end))}
      ${field('locator', 'Page, chapter or locator', note?.outline?.locator)}
      ${select('access', 'Observation source', optionList(workspace.referenceAccess, note?.outline?.access || 'Creator observation'))}</div>
    ${textarea('body', 'What happens and what can you learn from it?', note?.body)}
    <div>${checkbox('includeInAI', 'Allow this observation in AI context', 'yes', note?.includeInAI)}</div>
    <div><button>${note ? 'Save observation revision' : 'Add observation'}</button></div>
  </form>`;
}

export function libraryNoteData(values, form) {
  return { title: values.title, body: values.body, includeInAI: form.has('includeInAI'),
    outline: { kind: values.kind, at: libraryTimestamp(values.at), end: libraryTimestamp(values.end),
      locator: values.locator, access: values.access } };
}

function annotation(note, workspace) {
  const { at, end, kind, locator, access } = note.outline;
  const location = at == null ? locator : [timecode(at), timecode(end)].filter(Boolean).join('–');
  return `<article class="record">
    <div class="meta">${badge(kind)}${location ? badge(location) : ''}<small>${e(access)}</small></div>
    <h3>${e(note.title)}</h3><p class="prose">${e(note.body)}</p>
    <details><summary>Edit observation</summary>${notesForm(note, workspace)}</details></article>`;
}

export function libraryCards(entries, query = '') {
  const matching = entries.filter(item =>
    [item.title, item.body, item.reference?.credit, item.reference?.format, item.reference?.tags.join(' '), item.technique?.credit]
      .join(' ').toLowerCase().includes(query.toLowerCase().trim()));
  return matching.map(item => `<article class="card"><div class="meta">${badge(item.reference?.format || 'Technique')}</div>
    <h3>${link(`#library/${item.id}`, item.title, 'muted')}</h3><p>${e(excerpt(item.body))}</p>
    <small>${e(item.reference?.credit || item.technique?.credit)}</small></article>`).join('') ||
    '<p class="muted">No matching library entries.</p>';
}

export function libraryPage(data, selected, workspace) {
  const config = { ...workspace, libraryEntries: data.entries };
  if (!selected) return `<div class="hero"><h1>Reference library</h1></div>
    <div class="workspace"><section class="stack">
      <label class="field">Search library<input type="search" id="library-search"></label>
      <div id="library-matches" class="grid">${libraryCards(data.entries)}</div>
      <section class="card"><h2>Technique catalogue</h2>${data.catalogue.map((item, index) =>
        `<details class="record"><summary>${e(item.title)}</summary><small>${e(item.credit)}</small>
        <p>${e(item.body)}</p><p class="prose">${e(item.exercise)}</p>
        ${button('save-technique', 'Save to library', index)}</details>`).join('')}</section>
      </section><aside class="stack"><section class="card"><h2>Save a reference</h2>${libraryForm(null, config)}</section>
      <details class="card"><summary>Add a technique</summary>${libraryForm({ type: 'technique' }, config)}</details></aside></div>`;

  const { entry, notes } = selected;
  const destinations = [...workspace.projects, ...workspace.candidates, ...workspace.sessions];
  return `<a href="#library" class="muted">Reference library</a><div class="hero"><h1>${e(entry.title)}</h1></div>
    <div class="workspace"><section class="stack"><article class="card">
      <div class="meta">${badge(entry.reference?.format || 'Technique')}${entry.reference ? badge(entry.reference.access) : ''}</div>
      <p><small>${e(entry.reference?.credit || entry.technique?.credit)}</small></p>
      ${entry.url ? `<p><a href="${e(entry.url)}" target="_blank" rel="noreferrer">Open source</a></p>` : ''}
      ${entry.technique?.referenceId ? `<p>${link(`#library/${entry.technique.referenceId}`, 'Open source reference', 'muted')}</p>` : ''}
      <p class="prose">${e(entry.body)}</p>
      ${entry.technique?.exercise ? `<h2>Practice exercise</h2><p class="prose">${e(entry.technique.exercise)}</p>` : ''}
      </article>
      ${entry.type === 'reference' ? `<section class="card"><h2>Reverse outline</h2>
        ${notes.map(note => annotation(note, config)).join('')}
        <details open class="record"><summary>Add observation</summary>${notesForm(null, config)}</details>
      </section>` : ''}
    </section><aside class="stack">
      ${destinations.length ? `<section class="card"><h2>Link to workspace</h2>
        <form data-form="library-attach" data-id="${entry.id}">
          ${select('scopeId', 'Workspace', optionList(destinations.map(item => [item.id, `${item.title} · ${item.kind}`])))}
          <div><button>Link entry</button></div>
        </form></section>` : ''}
      <details class="card"><summary>Edit library entry</summary>${libraryForm(entry, config)}</details>
    </aside></div>`;
}

export function techniqueSuggestions(scope, operation) {
  const linked = new Set(scope.artifacts.map(item => item.libraryId).filter(Boolean));
  const matches = scope.techniques.filter(item => item.operations.includes(operation));
  const linkedReferences = scope.artifacts.filter(item => item.libraryId && item.type === 'reference');
  const savedTitles = new Set(scope.techniques.map(item => item.title));
  const starter = scope.starterTechniques.filter(item => item.operations.includes(operation) && !savedTitles.has(item.title)).slice(0, 4);
  if (!matches.length && !linkedReferences.length && !starter.length) return '';
  return `<details class="card"><summary>References and techniques</summary>
    ${linkedReferences.map(item => `<div class="record">${link(`#library/${item.libraryId}`, item.title, 'muted')}</div>`).join('')}
    ${matches.map(item => `<div class="record row">${link(`#library/${item.id}`, item.title, 'muted')}
      ${linked.has(item.id) ? badge('Linked') : button('link-technique', 'Link', item.id, 'quiet')}</div>`).join('')}
    ${starter.map(item => `<div class="record row">${e(item.title)}
      ${button('link-starter-technique', 'Save and link', item.index, 'quiet')}</div>`).join('')}
  </details>`;
}
