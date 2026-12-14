import { e, label, badge, optionList, button, link, field, textarea, select, checkbox, excerpt } from './ui.js';
import { contextRecordIds } from './context-records.js';
import { helpPage } from './help.js';
import { reviewDetails, screeningPanel } from './editorial.js';
import { libraryCards, libraryEntryData, libraryNoteData, libraryPage, techniqueSuggestions } from './references.js';
import { storyChanges, storyFields, storyWorkshop } from './story.js';
import { retrospectiveData, retrospectivePanel } from './retrospective.js';
import {
  answerHistory, competitorChanges, competitorFields, discoverQueue, questionAnswer, questionDefinition,
  questionnairePanel, searchQueuePanel
} from './inquiry.js';
import {
  analyticsPanel, evidencePanel, mediaRecord, orderScenes, productionStudio, reusableAssets,
  studioChanges, studioFields
} from './studio.js';
const main = document.querySelector('main');
const notice = document.querySelector('#notice');
const state = { workspace: null, scope: null, document: null, filter: '', compare: new Set(), histories: new Map() };
let running;
let toastTimer;
let navigation = 0;
const dirty = new Set();

const pill = key => state.workspace.pillars[key] || key;
const pillarOptions = selected => optionList(Object.entries(state.workspace.pillars), selected);
const methodField = (name, text, selected) => `<fieldset><legend>${e(text)}</legend><div class="row">${Object.entries(state.workspace.pillars)
  .map(([key, nameLabel]) => checkbox(name, nameLabel, key, selected.includes(key))).join('')}</div></fieldset>`;
const scopeLink = (record, tab = '') => `#${record.kind}/${record.id}${tab ? `/${tab}` : ''}`;
const isExternal = value => {
  try { return ['http:', 'https:'].includes(new URL(value).protocol); } catch { return false; }
};

async function api(path, { method = 'GET', data, signal } = {}) {
  const options = { method, signal };
  if (data !== undefined) {
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify(data);
  }
  const response = await fetch(path, options);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Request failed.');
  return result;
}

function toast(message, error = false) {
  notice.textContent = message;
  notice.setAttribute('role', error ? 'alert' : 'status');
  clearTimeout(toastTimer);
  if (message) toastTimer = setTimeout(() => { notice.textContent = ''; }, error ? 12000 : 5500);
}

function sectionTitle(title, text = '') {
  return `<div class="hero"><h1>${e(title)}</h1>${text ? `<p class="intro">${e(text)}</p>` : ''}</div>`;
}

function home() {
  const { projects, sessions } = state.workspace;
  const recent = [...projects, ...sessions].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 6);
  return `${sectionTitle('Faust Pixel')}
    <div class="entry-grid">
      <section class="card"><h2>Discover an idea</h2><p>Explore an observation, a creative territory, or start with a blank brief.</p>
        ${link('#discover', 'Open Discover')}</section>
      <section class="card"><h2>Develop a project</h2><p>Take an existing premise through research, writing, production and publication.</p>
        ${link('#projects', 'Open Projects', 'button primary')}</section>
    </div>
    ${recent.length ? `<section class="section"><h2>Recent work</h2><div class="grid">${recent.map(simpleCard).join('')}</div></section>` : ''}`;
}

function simpleCard(record) {
  return `<article class="card"><div class="meta">${badge(record.stage || record.discoveryMode)} ${badge(record.mode)}</div>
    <h3><a href="${scopeLink(record)}">${e(record.title)}</a></h3>
    <p>${e(excerpt(record.premise || record.brief))}</p></article>`;
}

function discover() {
  const { sessions, candidates } = state.workspace;
  return `${sectionTitle('Discover', 'Start with a blank brief or bring a question, object, observation or constraint.')}
    <div class="workspace"><section class="card"><h2>New session</h2><form data-form="new-session">
      ${field('title', 'Session name', '', 'placeholder="Open discovery"')}
      ${textarea('brief', 'Brief or notes')}
      ${methodField('pillars', 'Pillars', Object.keys(state.workspace.pillars))}
      <div class="grid">${select('mode', 'Depth', optionList(['Quick', 'Standard', 'Deep'], 'Standard'))}
      ${select('discoveryMode', 'Approach', optionList(['Open exploration', 'Territory research', 'Pillar catalogue', 'Observation development', 'Project spin-offs', 'Cross-disciplinary synthesis', 'Time-boxed challenge', 'Reference study']))}</div>
      <div><button class="primary">Start session</button></div></form></section>
    <section class="card"><h2>Saved sessions</h2>${sessions.length ? sessions.map(session =>
      `<div class="record"><a href="${scopeLink(session)}">${e(session.title)}</a><br><small>${e(session.discoveryMode)} · ${e(session.mode)}</small></div>`
    ).join('') : '<p class="muted">Your discovery sessions will appear here.</p>'}</section></div>
    ${discoverQueue(state.workspace, scopeLink)}
    <section class="section" id="catalogue"><div class="toolbar"><h2>Idea catalogue</h2>
    <div class="row"><label>Find ideas <input id="catalogue-search" type="search" value="${e(state.filter)}"></label>
    ${button('compare', 'Compare selected')}</div></div><div id="comparison"></div>
    <div id="candidate-list" class="grid">${candidateList(candidates)}</div></section>`;
}

function candidateList(candidates) {
  const search = state.filter.toLowerCase().trim();
  const matches = candidates.filter(item => [item.title, item.premise, item.status, pill(item.primaryPillar)]
    .join(' ').toLowerCase().includes(search));
  return matches.length ? matches.map(candidateCard).join('') : '<p class="muted">No matching candidates.</p>';
}

function candidateCard(item) {
  return `<article class="card"><div class="meta">${badge(pill(item.primaryPillar))} ${badge(item.status)} ${badge(item.evidenceStatus)}</div>
    <h3><a href="${scopeLink(item)}">${e(item.title)}</a></h3>
    <p>${e(item.premise)}</p>${item.audienceEntryPoint ? `<p class="muted">${e(item.audienceEntryPoint)}</p>` : ''}
    <small>${e(item.estimatedEffort || item.recommendation)}</small>
    <div>${checkbox('compare', 'Select for comparison', item.id, state.compare.has(item.id))}</div></article>`;
}

function projects() {
  return `${sectionTitle('Projects', 'Develop a premise, draft a script or plan the next shoot.')}
    <div class="workspace"><section class="card"><h2>New project</h2><form data-form="new-project">
      ${field('title', 'Working title', '', 'required maxlength="300"')}
      ${textarea('premise', 'Premise or draft')}
      ${select('primaryPillar', 'Primary pillar', pillarOptions())}
      ${select('mode', 'Depth', optionList(['Quick', 'Standard', 'Deep'], 'Standard'))}
      <div><button class="primary">Create project</button></div></form></section>
      <section class="stack" aria-label="Saved projects">${state.workspace.projects.map(simpleCard).join('') || '<p class="muted">Your projects will appear here.</p>'}</section></div>`;
}

const tabs = {
  session: ['Ideas', 'Questions', 'Research', 'Experiments', 'Relationships', 'Feedback', 'AI runs'],
  candidate: ['Premise', 'Questions', 'Research', 'Screening', 'Experiments', 'Relationships', 'Feedback', 'AI runs'],
  project: ['Premise', 'Questions', 'Research', 'Experiments', 'Comedy', 'Narrative', 'Script', 'Production', 'Packaging', 'Publication', 'Retrospective', 'AI runs']
};
const tabTypes = {
  premise: ['premise', 'note', 'question', 'answer', 'decision', 'feedback'],
  ideas: ['question', 'answer', 'note'],
  research: ['source', 'claim', 'competitor', 'reference', 'technique'],
  experiments: ['experiment', 'observation', 'dataset'],
  relationships: ['relationship'],
  feedback: ['feedback', 'decision'],
  comedy: ['comedy'],
  narrative: ['beat'],
  script: ['script'],
  production: ['cue', 'shot', 'asset', 'edit'],
  packaging: ['title', 'thumbnail'],
  publication: ['publication', 'analytics', 'retrospective']
};
const defaultOps = {
  ideas: 'discover', premise: 'premise', questions: 'questionnaire', research: 'research', screening: 'screening', experiments: 'experiment',
  relationships: 'relationships', feedback: 'chat', comedy: 'comedy', narrative: 'narrative',
  script: 'script', production: 'production', packaging: 'packaging', publication: 'publication', retrospective: 'retrospective'
};

function scopePage(tabParam) {
  const { record, artifacts, candidates, suggestions, runs, sourceRun } = state.scope;
  const available = tabs[record.kind];
  const active = tabParam || available[0].toLowerCase();
  const types = tabTypes[active] || [];
  const records = artifacts.filter(item => types.includes(item.type));
  const studio = ['production', 'storyboard', 'timeline'].includes(active) && record.kind === 'project';
  const tabName = studio ? 'Production' : available.find(name => name.toLowerCase() === active) || available[0];
  const showAI = active !== 'ai runs' && active !== 'reading';
  return `<a class="muted" href="#${record.kind === 'project' ? 'projects' : 'discover'}">${record.kind === 'project' ? 'Projects' : 'Discover'}</a>
    ${sectionTitle(record.title, record.kind === 'candidate' ? record.premise : '')}
    <div class="meta">${badge(record.kind === 'session' ? record.mode : pill(record.primaryPillar))}
    ${record.stage ? badge(record.stage) : ''}${record.status ? badge(record.status) : ''}</div>
    <nav class="subnav" aria-label="Workspace tools">${available.map(name =>
      `<a href="${scopeLink(record, encodeURIComponent(name.toLowerCase()))}" ${name === tabName ? 'aria-current="page"' : ''}>${e(name)}</a>`
    ).join('')}</nav>
    ${active === 'ai runs' ? runList(sourceRun ? [...runs, sourceRun] : runs) : active === 'reading' ? reading(orderScenes(artifacts.filter(x => x.type === 'script'))) :
    `<div class="workspace"><div class="stack">
      ${active === 'ideas' ? sessionSettings(record) + manualCandidate(record) + `<div class="grid">${candidates.map(candidateCard).join('')}</div>` : ''}
      ${active === 'premise' ? recordSettings(record) : ''}
      ${active === 'questions' ? questionnairePanel(state.scope, state.workspace) : ''}
      ${active === 'research' ? searchQueuePanel(state.scope, state.workspace) + researchSearch() : ''}
      ${record.kind === 'candidate' && active === 'research' ? link(scopeLink(record, 'screening'), 'Screen with saved research') : ''}
      ${record.kind === 'candidate' && active === 'screening' ? screeningPanel(record, artifacts, state.workspace) : ''}
      ${active === 'script' ? `<div class="row">${link(scopeLink(record, 'reading'), 'Reading view')}
        ${link(scopeLink(record, 'storyboard'), 'Storyboard')}${link(scopeLink(record, 'timeline'), 'Timeline')}
        ${button('export-script', 'Export Markdown')}</div>` : ''}
      ${studio ? productionStudio(active, record, artifacts) : ''}
      ${active === 'publication' ? analyticsPanel(artifacts, state.workspace.analyticsMetrics, state.workspace.youtubeAnalytics) : ''}
      ${active === 'publication' && record.kind === 'project' ? link(scopeLink(record, 'retrospective'), 'Review a publication') : ''}
      ${active === 'retrospective' ? retrospectivePanel(state.scope, state.workspace) : ''}
      ${['comedy', 'narrative'].includes(active) ? storyWorkshop(active, artifacts, state.workspace) : ''}
      ${techniqueSuggestions(state.scope, studio ? 'production' : defaultOps[active] || 'chat')}
      ${active === 'production' || active === 'experiments' ? `<div class="row">${button('export-csv', active === 'production' ? 'Export shot list' : 'Export experiment records', active)}</div>` : ''}
      ${types.length ? `<section class="card"><h2>${e(tabName)} records</h2>
        ${(active === 'script' ? orderScenes(records) : records).map(artifact).join('') || '<p class="muted">No records yet.</p>'}
        ${artifactForm(types)}</section>` : ''}
      ${suggestions.length ? `<section class="card"><h2>Suggestion review</h2>${suggestions.map(suggestion).join('')}</section>` : ''}
    </div>${showAI && !(active === 'screening' && record.status === 'commissioned') ? aiPanel(record, studio ? 'production' : defaultOps[active] || 'chat', artifacts) : ''}</div>`}`;
}

function sessionSettings(record) {
  return `<details class="card"><summary>Session settings</summary><form data-form="edit-workspace">
    ${field('title', 'Session name', record.title, 'required')}
    ${textarea('brief', 'Brief', record.brief)}
    ${methodField('pillars', 'Pillars', record.pillars)}
    ${select('mode', 'Depth', optionList(['Quick', 'Standard', 'Deep'], record.mode))}
    <div><button>Save session</button></div></form></details>`;
}

function manualCandidate(record) {
  return `<details class="card"><summary>Capture an idea</summary><form data-form="new-candidate">
    ${field('title', 'Working title', '', 'required')}
    ${textarea('premise', 'Premise', '', 'required')}
    ${select('primaryPillar', 'Pillar', optionList(record.pillars.map(key => [key, pill(key)])))}
    <div><button>Save candidate</button></div></form></details>`;
}

function recordSettings(record) {
  const candidate = record.kind === 'candidate';
  const catalogue = state.workspace.candidates.filter(item => item.id !== record.id);
  return `<section class="card"><h2>${candidate ? 'Candidate details' : 'Project details'}</h2>
    ${candidate ? `<div class="row">${record.projectId ? link(`#project/${record.projectId}`, 'Open commissioned project') :
      button('commission', 'Commission as project', record.id, 'primary')}</div>` :
    (record.candidateId ? `<p>${link(`#candidate/${record.candidateId}`, 'View original candidate', 'muted')}</p>` : '')}
    <form data-form="edit-workspace">
      ${field('title', 'Working title', record.title, 'required')}
      ${textarea('premise', 'Premise', record.premise, 'required')}
      ${select('primaryPillar', 'Primary pillar', pillarOptions(record.primaryPillar))}
      ${methodField('secondaryPillars', 'Supporting pillars', record.secondaryPillars)}
      ${candidate ? `
        ${select('status', 'Editorial status', optionList(record.projectId ? ['commissioned'] : state.workspace.candidateStates, record.status))}
        ${field('differentiation', 'Differentiation', record.differentiation)}
        ${field('estimatedEffort', 'Estimated effort', record.estimatedEffort)}
        ${textarea('recommendation', 'Editorial assessment', record.recommendation)}
        ${textarea('editorialNote', 'Reason for the current editorial status', record.editorialNote)}
        ${catalogue.length ? `<label class="field">Related ideas<select multiple name="relatedCandidateIds" size="3">${catalogue.map(item =>
          `<option value="${item.id}" ${record.relatedCandidateIds.includes(item.id) ? 'selected' : ''}>${e(item.title)}</option>`).join('')}</select></label>` : ''}`
      : `${select('stage', 'Project stage', optionList(state.workspace.stages, record.stage))}
        ${select('mode', 'Depth', optionList(['Quick', 'Standard', 'Deep'], record.mode))}
        ${textarea('constraints', 'Production constraints', record.constraints)}
        <div>${checkbox('allowAI', 'Include this project in AI requests', 'yes', record.allowAI)}</div>`}
      <div><button class="primary">Save details</button></div>
    </form>
    ${candidate ? candidateDossier(record) + `<details class="record"><summary>Branch this idea</summary>
      ${deriveForm([record], 'Save branch')}</details>` : ''}</section>`;
}

function deriveForm(candidates, action) {
  return `<form data-form="derive-candidate" data-ids="${candidates.map(item => item.id).join(',')}">
    ${field('title', 'Working title', '', 'required')}
    ${textarea('premise', 'Developed premise', candidates.length === 1 ? candidates[0].premise : '', 'required')}
    <div><button>${e(action)}</button></div></form>`;
}

function candidateDossier(item) {
  const fields = [
    ['Observation', item.rawObservation], ['Discovery route', item.discoveryMethod],
    ['Audience entry point', item.audienceEntryPoint], ['Tension or undertaking', item.centralTensionOrUndertaking],
    ['Viewer reward', item.viewerReward], ['Creator fit', item.creatorFit], ['Premise variants', item.premiseVariants],
    ['Research questions', item.researchQuestions], ['Experiment or activity', item.experimentOrActivity],
    ['Narrative possibilities', item.narrativePossibilities], ['Comic possibilities', item.comicPossibilities],
    ['Visual opportunities', item.visualOpportunities], ['Uncertainties', item.risksAndUncertainties]
  ];
  return `<details class="section"><summary>Discovery dossier</summary>${fields.filter(([, value]) => value?.length)
    .map(([key, value]) => `<div class="record"><strong>${e(key)}</strong><div class="prose">${e(Array.isArray(value) ? value.join('\n') : value)}</div></div>`).join('')}
    ${item.editorialRatings.map(rating => `<div class="record">${e(rating.criterion)} · ${rating.score}/5 <small>${e(rating.rationale)}</small></div>`).join('')}
    ${item.sourceIds.map(id => { const source = state.scope.artifacts.find(record => record.id === id);
      return source ? `<div class="record">${e(source.title)} · ${e(source.status)}</div>` : ''; }).join('')}
    ${item.relatedCandidateIds.map(id => state.workspace.candidates.find(other => other.id === id)).filter(Boolean)
      .map(other => `<div>${link(scopeLink(other), other.title, 'muted')}</div>`).join('')}</details>`;
}

function artifactForm(types) {
  return `<details class="record"><summary>Add a record</summary><form data-form="new-artifact">
    ${select('type', 'Record type', optionList(types.map(type => [type, label(type)])))}
    ${field('title', 'Title', '', 'required')}
    ${textarea('body', 'Content')}
    ${field('url', 'Source or file URL', '', 'type="url"')}
    <div><button>Add record</button></div></form></details>`;
}

function artifact(item) {
  const history = state.histories.get(item.id);
  const script = item.type === 'script';
  const inherited = item.scopeId !== state.scope.record.id;
  return `<details class="record" data-record="${item.id}" ${script ? 'open' : ''}>
    <summary>${e(item.title)} <small>${e(label(item.type))}${inherited ? ' · from discovery' : ''}</small></summary>
    ${item.url && isExternal(item.url) ? `<a href="${e(item.url)}" target="_blank" rel="noopener noreferrer">${e(item.url)}</a>` : ''}
    ${item.source ? `<p><small>${e(item.source.provider)} · ${e(item.source.access)} · ${e(item.source.retrievedAt.slice(0, 10))}</small></p>` : ''}
    ${mediaRecord(item)}
    ${item.libraryId ? `<p>${link(`#library/${item.libraryId}`, 'Open linked library entry', 'muted')}</p>` : ''}
    ${item.screening ? reviewDetails(item.screening, state.scope.artifacts) : ''}
    <form data-form="edit-artifact" data-id="${item.id}" data-version="${item.version}" data-type="${item.type}">
      ${field('title', 'Title', item.title, 'required')}
      ${textarea('body', script ? 'Script' : 'Content', item.body, script ? 'class="editor script" data-autosave' : '')}
      ${field('url', 'Source or file URL', item.url, 'type="url"')}
      ${studioFields(item, state.scope.artifacts)}
      ${competitorFields(item)}
      ${storyFields(item, state.scope.artifacts, state.workspace)}
      ${select('status', 'Evidence status', optionList(['unverified', 'metadata only', 'accessed', 'established', 'conditional', 'contested', 'preliminary', 'speculative', 'philosophical', 'observed'], item.status))}
      ${['claim', 'relationship', 'answer', 'observation', 'dataset', 'cue', 'shot', 'asset'].includes(item.type) ?
        `<label class="field">Linked records<select multiple name="relatedIds" size="3">${state.scope.artifacts.filter(other => other.id !== item.id).map(other =>
          `<option value="${other.id}" ${item.relatedIds.includes(other.id) ? 'selected' : ''}>${e(other.title)} · ${e(other.type)}</option>`).join('')}</select></label>` : ''}
      <div>${checkbox('includeInAI', 'Include in AI context', 'yes', item.includeInAI)}</div>
      <div class="row"><button>Save</button>${button('record-history', 'History', item.id, 'quiet')}
        ${script ? button('review-selection', 'Review selected text', item.id, 'quiet') : ''}</div>
    </form>
    ${evidencePanel(item, state.scope.artifacts, state.workspace.evidenceRelations)}
    ${history ? `<details open><summary>Saved revisions</summary>${history.map(row =>
      `<div class="row"><small>Version ${row.version} · ${e(new Date(row.createdAt).toLocaleString())}</small>
        ${row.version === item.version ? '' : button('restore-record', 'Restore', `${item.id}/${item.version}/${row.version}`, 'quiet')}</div>`
    ).join('')}</details>` : ''}</details>`;
}

function suggestion(item) {
  return `<details class="record"><summary>${e(item.title)} <small>${e(item.status)}</small></summary>
    ${item.status === 'proposed' ? `<form data-form="review" data-id="${item.id}">
      ${item.scriptPatch ? `<div class="script-original"><strong>Original passage</strong><p class="prose">${e(item.scriptPatch.original)}</p></div>` : ''}
      ${item.search ? `<p><small>Search ${e(item.search.provider)} for ${e(item.search.query)}</small></p>` : ''}
      ${item.screening ? reviewDetails(item.screening, state.scope.artifacts) : ''}
      ${item.question ? `<p><small>Answer format · ${e(item.question.format)}${item.question.options.length ? ` · ${e(item.question.options.join(' / '))}` : ''}</small></p>` : ''}
      ${textarea('body', item.scriptPatch ? 'Proposed replacement' : 'Proposed content', item.body)}
      ${field('reason', 'Reason or feedback')}
      <div class="row"><button name="status" value="accepted" class="primary">${item.screening ? 'Apply editorial decision' :
        item.lesson ? 'Queue lesson for approval' : 'Accept as record'}</button>
      ${item.scriptPatch ? '<button name="status" value="apply" class="primary">Apply to selected passage</button>' : ''}
      <button name="status" value="rejected" class="quiet">Reject</button></div></form>` :
      `<p class="prose">${e(item.body)}</p>${item.reason ? `<p>${e(item.reason)}</p>` : ''}`}</details>`;
}

function reading(records) {
  return `<section class="card reading">${records.map(item => `<h2>${e(item.title)}</h2><p class="prose">${e(item.body)}</p>`)
    .join('') || 'Add a script to open reading mode.'}${button('print', 'Print', '', 'no-print')}</section>`;
}

function researchSearch() {
  return `<details class="card"><summary>Search without saving a task</summary>
    <form data-form="research-search">
    ${select('provider', 'Search provider', optionList([['crossref', 'Crossref publications'],
      ...(state.workspace.competitionSearch ? [['youtube', 'YouTube competing coverage']] : [])]))}
    ${field('query', 'Search terms shared with the provider', '', 'required maxlength="300"')}
    <div><button>Search</button></div></form>
    <div id="research-results"></div></details>`;
}

function aiPanel(record, operation, artifacts) {
  const ops = state.workspace.operations.filter(key => {
    if (key === 'screening') return record.kind === 'candidate' && record.status !== 'commissioned';
    return record.kind === 'session' || key !== 'discover';
  });
  const included = new Set(contextRecordIds(artifacts, operation));
  return `<aside class="card"><h2>Creative assistant</h2>
    <p class="muted">${state.workspace.configuredModel ?
      'Run sends the selected workspace records, approved memory and applicable methodology to your configured model.' :
      `Enable model-assisted work in the local configuration. ${link('#help/gemini', 'AI setup', 'muted')}`}</p>
    <form data-form="ai">
      ${select('operation', 'Action', optionList(ops.map(key => [key, label(key)]), operation))}
      <div id="selected-passage"></div>
      ${textarea('request', 'Direction or question')}
      ${artifacts.some(item => item.includeInAI) ? `<details><summary>Included records</summary>
        <p><small>The action selects relevant records by default. Choose up to 30 records.</small></p>
        <div class="stack">${artifacts.filter(item => item.includeInAI).map(item => checkbox('artifactIds', item.title, item.id, included.has(item.id))).join('')}</div>
      </details>` : ''}
      <div class="row"><button class="primary" name="intent" value="run" ${state.workspace.configuredModel && record.allowAI !== false ? '' : 'disabled'}>Run action</button>
      <button name="intent" value="preview" class="quiet">Preview context</button>
      ${button('cancel', 'Cancel run', '', 'quiet')}</div>
    </form><div id="ai-result" class="section"></div></aside>`;
}

function traceHtml(trace) {
  if (trace.error) return `<div class="record"><strong>${e(pill(trace.primaryPillar))}</strong><p class="error">${e(trace.error)}</p></div>`;
  return `<div class="record"><strong>${e(pill(trace.primaryPillar))}</strong>
    <ul>${trace.documents.map(doc => `<li>${e(doc.id)} · <code>${e(doc.hash)}</code><br><small>Sections ${e(doc.sections.join(', '))}</small></li>`).join('')}</ul>
    <p class="muted">${trace.recordIds.length} workspace records · ${trace.memoryIds.length} approved memory records</p>
    <details><summary>Record identifiers</summary><p class="prose"><code>${e([...trace.recordIds, ...trace.memoryIds].join('\n'))}</code></p>
    ${trace.libraryRevisions?.length ? `<p class="prose"><strong>Library revisions</strong>\n${e(trace.libraryRevisions.map(item =>
      `${item.id} · revision ${item.version}`).join('\n'))}</p>` : ''}
    ${trace.retrospectiveRevisions?.length ? `<p class="prose"><strong>Reviewed publication revisions</strong>\n${e(trace.retrospectiveRevisions
      .flatMap(review => [review, review.publication, ...review.snapshots].filter(Boolean))
      .map(item => `${item.id} · revision ${item.version}`).join('\n'))}</p>` : ''}</details></div>`;
}

function runList(runs) {
  return `<section class="card"><h2>AI run history</h2>${runs.length ? runs.map(run =>
    `<details class="record"><summary>${e(label(run.operation))} · ${e(run.status)} <small>${e(new Date(run.createdAt).toLocaleString())}</small></summary>
      ${run.trace.request ? `<p class="prose"><strong>Creator direction</strong>\n${e(run.trace.request)}</p>` : ''}
      <p class="prose">${e(run.result?.summary || run.result?.message)}</p>
      ${run.trace.model ? `<p><small>${run.trace.provider === 'gemini' ? 'Gemini · ' : ''}${e(run.trace.model)}</small></p>` : ''}
      ${run.result?.uncertainties?.length ? `<p class="prose">${e(run.result.uncertainties.join('\n'))}</p>` : ''}
      ${traceHtml(run.trace)}</details>`).join('') : '<p class="muted">Run an action to record the methodology it received.</p>'}</section>`;
}

function knowledge() {
  const current = state.document;
  return `${sectionTitle('Knowledge', 'Edit methodology, review creative memory and export the workspace.')}
    <div class="workspace"><div class="stack">
    <section class="card"><h2>Methodology registry</h2><div class="stack">${state.documents.map(doc =>
      `<div class="record"><a href="#knowledge/${e(doc.id)}">${e(doc.title)}</a><br><small>${doc.activeHash ? e(doc.activeHash.slice(0, 12)) : 'Source inactive'}</small></div>`
    ).join('')}</div></section>
    ${current ? documentEditor(current) : ''}</div>
    <div class="stack"><section class="card"><h2>Creative memory</h2>
    <form data-form="new-memory">
      ${field('title', 'Preference name', '', 'required')}
      ${textarea('body', 'Preference or lesson', '', 'required')}
      ${select('pillar', 'Pillar', optionList([['', 'All pillars'], ...Object.entries(state.workspace.pillars)]))}
      ${select('operation', 'Operation', optionList([['', 'All operations'], ...state.workspace.operations.map(key => [key, label(key)])]))}
      <div>${checkbox('approved', 'Approve for future AI requests', 'yes')}</div><div><button>Save memory</button></div></form>
    ${state.workspace.memory.map(memoryCard).join('')}</section>
    <section class="card"><h2>Backup</h2>
      <p class="row">${link('/api/backup', 'Download JSON backup')}${link('/api/backup.sqlite', 'Download SQLite snapshot')}</p>
      <form data-form="import"><label class="field">Restore into an empty workspace<input name="file" type="file" accept=".json,application/json" required></label>
      <div><button>Import backup</button></div></form></section></div></div>`;
}

function documentEditor(doc) {
  return `<section class="card"><h2>${e(doc.title)}</h2>
    ${doc.sourcePath ? `<small>${e(doc.sourcePath)}</small>` : ''}
    ${doc.diagnostic ? `<p class="muted">${e(doc.diagnostic)}</p>` : ''}
    ${doc.activeHash ? `<p><small>Active revision <code>${e(doc.activeHash)}</code></small></p>` : ''}
    <form data-form="methodology">${textarea('content', 'Active Markdown', doc.content, 'class="editor" required')}
    <div><button class="primary">Approve and activate revision</button></div></form>
    ${doc.history.length ? `<details class="record"><summary>Revisions</summary>${doc.history.map(row =>
      `<div class="record"><code>${e(row.hash)}</code><br><small>${e(row.provenance)} · ${e(row.createdAt.slice(0, 10))}</small>
      <div class="row">${button('view-revision', 'View Markdown', row.hash, 'quiet')}
      ${row.hash === doc.activeHash ? '' : button('rollback-method', 'Activate revision', row.hash, 'quiet')}</div>
      <div data-revision="${e(row.hash)}"></div></div>`).join('')}</details>` : ''}
    ${doc.sectionIndex?.length ? `<details class="record"><summary>Worksheet sections and routing</summary>
       <ol>${doc.sectionIndex.map(section => `<li>${e(section.id)} · ${e(section.heading)}</li>`).join('')}</ol>
       ${Object.entries(doc.operationRoutes).map(([op, sections]) => `<p><strong>${e(label(op))}</strong> <small>${e(sections.join(', '))}</small></p>`).join('')}
    </details>` : ''}</section>`;
}

function memoryCard(item) {
  return `<details class="record"><summary>${e(item.title)} <small>${e(item.status)}</small></summary>
    ${item.origin ? `<p>${link(`#project/${item.origin.projectId}/retrospective`, 'Open originating retrospective', 'muted')}
      <small> · revision ${item.origin.retrospectiveVersion}</small></p>` : ''}
    <form data-form="edit-memory" data-id="${item.id}" data-version="${item.version}">
      ${field('title', 'Preference name', item.title, 'required')}${textarea('body', 'Preference or lesson', item.body, 'required')}
      ${select('pillar', 'Pillar', optionList([['', 'All pillars'], ...Object.entries(state.workspace.pillars)], item.pillar || ''))}
      ${select('operation', 'Operation', optionList([['', 'All operations'], ...state.workspace.operations.map(key => [key, label(key)])], item.operation || ''))}
      ${select('status', 'Status', optionList(['proposed', 'approved', 'retired'], item.status))}
      <div><button>Save changes</button></div></form></details>`;
}

function path() {
  return (location.hash.slice(1) || 'home').split('/').map(value => decodeURIComponent(value));
}

function navigateHelp(id) {
  main.querySelectorAll('.help-toc a').forEach(anchor => {
    if (id && anchor.hash === `#help/${id}`) anchor.setAttribute('aria-current', 'location');
    else anchor.removeAttribute('aria-current');
  });
  const heading = id && document.getElementById(`help-title-${id}`);
  if (heading) {
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: 'start' });
  } else {
    main.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}

async function render({ focus = false } = {}) {
  const requestId = ++navigation;
  const [page, id, tab] = path();
  try {
    const workspace = await api('/api/workspace');
    const scope = ['session', 'project', 'candidate'].includes(page) ? await api(`/api/scope/${id}`) : null;
    const documents = page === 'knowledge' ? await api('/api/methodology') : null;
    const documentRecord = page === 'knowledge' && id ? await api(`/api/methodology/${id}`) : null;
    const library = page === 'library' ? await api('/api/library') : null;
    const librarySelection = library && id ? await api(`/api/library/${id}`) : null;
    if (requestId !== navigation) return;
    Object.assign(state, { workspace, scope, documents, document: documentRecord, library, librarySelection, page });
    const selected = scope ? (page === 'project' ? 'projects' : 'discover') : page;
    document.querySelectorAll('[data-nav]').forEach(anchor => {
      if (anchor.dataset.nav === selected) anchor.setAttribute('aria-current', 'page');
      else anchor.removeAttribute('aria-current');
    });
    document.querySelector('#connection').textContent = workspace.configuredModel
      ? (workspace.aiProvider === 'gemini' ? 'Gemini configured' : 'Model configured') : 'Manual workspace';
    main.innerHTML = scope ? scopePage(tab) : ({
      home, discover, projects, knowledge, library: () => libraryPage(library, librarySelection, workspace),
      help: () => helpPage(workspace, id)
    }[page] || home)();
    main.querySelectorAll('[data-timeline-start]').forEach(bar => {
      const start = Number(bar.dataset.timelineStart) + 1;
      const end = Math.max(start + 1, Number(bar.dataset.timelineEnd) + 1);
      bar.style.gridColumn = `${start} / ${end}`;
    });
    if (page === 'help' && (id || focus)) navigateHelp(id);
    else if (focus) main.focus();
  } catch (error) {
    if (requestId === navigation) main.innerHTML = `<h1>Workspace unavailable</h1><p role="alert">${e(error.message)}</p>`;
  }
}

function formValues(form) {
  const data = new FormData(form);
  return {
    data, values: Object.fromEntries(data.entries())
  };
}

const create = (kind, data, scopeId) => api('/api/records', { method: 'POST', data: { kind, data, scopeId } });
const update = (id, version, changes) => api(`/api/records/${id}`, { method: 'PATCH', data: { version, changes } });

function exportFile(filename, content, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function artifactChanges(form) {
  const { data, values } = formValues(form);
  return {
    ...values, url: values.url || null,
    relatedIds: form.elements.relatedIds ? data.getAll('relatedIds') : undefined,
    includeInAI: data.has('includeInAI'),
    ...studioChanges(values, form.dataset.type),
    ...competitorChanges(values, form.dataset.type),
    ...storyChanges(values, form.dataset.type)
  };
}

const timers = new WeakMap();
const saves = new WeakMap();
function saveArtifact(form) {
  const changes = artifactChanges(form);
  const persist = async () => {
    const saved = await update(form.dataset.id, Number(form.dataset.version), changes);
    form.dataset.version = saved.version;
    const index = state.scope?.artifacts.findIndex(item => item.id === saved.id) ?? -1;
    if (index >= 0) state.scope.artifacts[index] = { ...state.scope.artifacts[index], ...saved };
    if (form.elements.body.value === changes.body) dirty.delete(form);
    return saved;
  };
  const pending = (saves.get(form) || Promise.resolve()).then(persist, persist);
  saves.set(form, pending);
  return pending;
}

async function invokeAI(form, data, values, intent) {
  const out = document.querySelector('#ai-result');
  const input = { scopeId: state.scope.record.id, operation: values.operation, request: values.request,
    artifactIds: data.getAll('artifactIds') };
  if (form.scriptSelection && values.operation === 'script') input.selection = form.scriptSelection;
  if (intent === 'preview') {
    const result = await api('/api/ai/preview', { method: 'POST', data: input });
    out.innerHTML = result.map(traceHtml).join('');
    return;
  }
  if (running) throw new Error('Wait for the current AI action or cancel it.');
  running = new AbortController();
  out.textContent = 'Running creative action…';
  try {
    const result = await api('/api/ai', { method: 'POST', data: input, signal: running.signal });
    await render();
    const current = document.querySelector('#ai-result');
    if (current && state.scope?.record.id === input.scopeId) current.innerHTML = result.map(item =>
      `<div class="record"><strong>${e(pill(item.pillar))}</strong><p class="prose">${e(item.error || item.summary)}</p>
      ${item.uncertainties?.length ? `<small>${e(item.uncertainties.join(' '))}</small>` : ''}</div>`).join('');
  } finally {
    running = null;
  }
}

main.addEventListener('submit', async event => {
  const form = event.target;
  if (!form.dataset.form) return;
  event.preventDefault();
  const { data, values } = formValues(form);
  const scope = state.scope?.record;
  const submitter = event.submitter;
  if (submitter) submitter.disabled = true;
  try {
    switch (form.dataset.form) {
      case 'new-session': {
        const record = await create('session', { ...values, title: values.title || 'Open discovery', pillars: data.getAll('pillars') });
        location.hash = scopeLink(record);
        return;
      }
      case 'new-project': {
        const record = await create('project', values);
        location.hash = scopeLink(record);
        return;
      }
      case 'new-candidate':
        await create('candidate', values, scope.id);
        break;
      case 'derive-candidate': {
        const candidate = await api('/api/candidates/derive', { method: 'POST', data: {
          ...values, ids: form.dataset.ids.split(',')
        } });
        location.hash = scopeLink(candidate);
        return;
      }
      case 'edit-workspace': {
        const patch = { ...values };
        if (scope.kind === 'session') patch.pillars = data.getAll('pillars');
        else patch.secondaryPillars = data.getAll('secondaryPillars').filter(key => key !== patch.primaryPillar);
        if (scope.kind === 'project') patch.allowAI = data.has('allowAI');
        if (scope.kind === 'candidate') patch.relatedCandidateIds = data.getAll('relatedCandidateIds');
        await update(scope.id, scope.version, patch);
        break;
      }
      case 'new-artifact':
        await create('artifact', { ...values, url: values.url || undefined }, scope.id);
        break;
      case 'library-entry': {
        const entry = libraryEntryData(values, data);
        if (form.dataset.id) await update(form.dataset.id, Number(form.dataset.version), entry);
        else {
          const saved = await api('/api/library', { method: 'POST', data: entry });
          location.hash = `#library/${saved.id}`;
          return;
        }
        break;
      }
      case 'reference-annotation': {
        const observation = libraryNoteData(values, data);
        if (form.dataset.id) await update(form.dataset.id, Number(form.dataset.version), observation);
        else await api(`/api/library/${state.librarySelection.entry.id}/notes`, { method: 'POST', data: observation });
        break;
      }
      case 'library-attach':
        await api(`/api/library/${form.dataset.id}/attach`, { method: 'POST', data: values });
        break;
      case 'question-definition': {
        const changes = { title: values.title, body: values.body, question: questionDefinition(values, data) };
        if (form.dataset.id) await update(form.dataset.id, Number(form.dataset.version), changes);
        else await create('artifact', { type: 'question', ...changes }, scope.id);
        break;
      }
      case 'question-response':
        await api(`/api/questionnaire/${scope.id}`, { method: 'POST', data: {
          questionId: form.dataset.id, questionVersion: Number(form.dataset.questionVersion),
          expectedVersion: form.dataset.version ? Number(form.dataset.version) : null,
          state: values.state, value: questionAnswer(form.dataset.format, values, data),
          notes: values.notes, includeInAI: data.has('includeInAI')
        } });
        break;
      case 'queue-search':
        await api(`/api/search-queue/${scope.id}`, { method: 'POST', data: values });
        break;
      case 'story-link': {
        const link = { kind: values.linkKind, fromId: values.fromId, toId: values.toId, active: data.has('active') };
        const changes = { title: link.kind, body: values.body, storyLink: link };
        if (form.dataset.id) await update(form.dataset.id, Number(form.dataset.version), changes);
        else await create('artifact', { type: 'story-link', ...changes }, scope.id);
        break;
      }
      case 'running-joke': {
        const changes = { title: values.title, body: values.body, runningJoke: {
          occurrenceIds: data.getAll('occurrenceIds'), escalation: values.escalation,
          finalPayoff: values.finalPayoff, active: data.has('active')
        } };
        if (form.dataset.id) await update(form.dataset.id, Number(form.dataset.version), changes);
        else await create('artifact', { type: 'running-joke', ...changes }, scope.id);
        break;
      }
      case 'screen-decision':
        await api(`/api/screening/${scope.id}`, { method: 'POST', data: {
          ...values, version: scope.version, evidenceIds: data.getAll('evidenceIds')
        } });
        break;
      case 'upload-media': {
        const file = data.get('file');
        if (!file?.size || file.size > 24 * 1024 * 1024) throw new Error('Choose a media file up to 24 MiB.');
        const query = new URLSearchParams({ name: file.name });
        const response = await fetch(`/api/media/${scope.id}?${query}`, { method: 'POST', body: file });
        if (!response.ok) throw new Error((await response.json()).error || 'Unable to upload media.');
        break;
      }
      case 'reuse-media':
        await api(`/api/media/${scope.id}/reuse`, { method: 'POST', data: values });
        break;
      case 'storyboard-shot':
        await create('artifact', {
          type: 'shot', title: values.title, body: values.body,
          production: { sceneId: form.dataset.scene, assetId: values.assetId || null }
        }, scope.id);
        break;
      case 'scene-timing': {
        const record = state.scope.artifacts.find(item => item.id === form.dataset.id);
        const timing = Object.fromEntries(['order', 'start', 'duration'].map(key => [key, values[key] ? Number(values[key]) : null]));
        await update(record.id, Number(form.dataset.version), { production: { ...record.production, ...timing } });
        break;
      }
      case 'analytics-csv': {
        const file = data.get('csv');
        if (!file?.size || file.size > 1_200_000) throw new Error('Choose an analytics CSV up to 1.2 MB.');
        const imported = await api(`/api/analytics/${scope.id}`, { method: 'POST', data: {
          publicationId: values.publicationId, collectedAt: values.collectedAt,
          start: values.start || undefined, end: values.end || undefined, csv: await file.text()
        } });
        await render();
        toast(`${imported.created} added · ${imported.updated} updated · ${imported.unchanged} unchanged · ${imported.ignored} aggregate rows skipped`);
        return;
      }
      case 'analytics-manual': {
        const metrics = Object.fromEntries(Object.keys(state.workspace.analyticsMetrics).filter(key => values[key] !== '')
          .map(key => [key, Number(values[key])]));
        await api(`/api/analytics/${scope.id}`, { method: 'POST', data: {
          snapshot: { ...values, metrics }
        } });
        break;
      }
      case 'analytics-youtube': {
        const result = await api(`/api/analytics/${scope.id}/youtube`, { method: 'POST', data: values });
        await render();
        toast(`YouTube returned ${result.reportedDays} reporting days · ${result.created} added · ${result.updated} updated.`);
        return;
      }
      case 'retrospective':
        await api(`/api/retrospectives/${scope.id}`, { method: 'POST',
          data: retrospectiveData(data, values, form, state.workspace.retrospectiveTopics) });
        break;
      case 'retrospective-lesson':
        await api(`/api/retrospectives/${form.dataset.id}/lesson`, { method: 'POST', data: {
          ...values, pillar: values.scope === 'pillar' ? scope.primaryPillar : null
        } });
        toast('Lesson saved for approval in Knowledge.');
        await render();
        return;
      case 'source-text':
        await api(`/api/sources/${form.dataset.id}`, { method: 'PUT', data: { version: Number(form.dataset.version), text: values.text } });
        break;
      case 'arxiv':
        await api(`/api/sources/${form.dataset.id}/arxiv`, { method: 'POST', data: { version: Number(form.dataset.version), paper: values.paper } });
        break;
      case 'link-evidence': {
        const source = state.scope.artifacts.find(item => item.id === values.sourceId);
        await api(`/api/evidence/${form.dataset.id}`, { method: 'POST', data: {
          ...values, sourceVersion: source.version, version: Number(form.dataset.version)
        } });
        break;
      }
      case 'edit-artifact':
        clearTimeout(timers.get(form));
        await saveArtifact(form);
        toast('Saved.');
        return;
      case 'review':
        await api(`/api/review/${form.dataset.id}`, { method: 'POST', data: {
          ...values, status: submitter?.value === 'apply' ? 'accepted' : submitter?.value,
          applyToScript: submitter?.value === 'apply'
        } });
        break;
      case 'new-memory':
        await create('memory', { ...values, pillar: values.pillar || undefined, operation: values.operation || undefined,
          status: data.has('approved') ? 'approved' : 'proposed' });
        break;
      case 'edit-memory':
        await update(form.dataset.id, Number(form.dataset.version), {
          ...values, pillar: values.pillar || null, operation: values.operation || null
        });
        break;
      case 'methodology':
        await api(`/api/methodology/${state.document.id}`, { method: 'PUT', data: { content: values.content, expectedHash: state.document.activeHash } });
        break;
      case 'import': {
        const result = await api('/api/backup', { method: 'POST', data: JSON.parse(await data.get('file').text()) });
        toast(`Imported ${result.records} records and ${result.documents} documents.`);
        await render();
        return;
      }
      case 'research-search': {
        state.research = await api('/api/research', { method: 'POST', data: values });
        const out = document.querySelector('#research-results');
        if (out && state.scope?.record.id === scope.id) out.innerHTML = state.research.map((item, index) =>
          `<div class="record"><a href="${e(item.url)}" target="_blank" rel="noopener noreferrer">${e(item.title)}</a>
          <p><small>${e(item.source.access)}</small></p>${button('save-source', 'Save source lead', index)}</div>`).join('') || '<p>No results found.</p>';
        return;
      }
      case 'ai':
        await invokeAI(form, data, values, submitter?.value);
        return;
    }
    dirty.delete(form);
    await render();
    toast('Saved.');
  } catch (error) {
    toast(error.name === 'AbortError' ? 'Run cancelled.' : error.message, error.name !== 'AbortError');
    if (form.dataset.form === 'ai' && document.querySelector('#ai-result')) {
      const out = document.querySelector('#ai-result');
      out.textContent = error.name === 'AbortError' ? 'Run cancelled.' : error.message;
    }
  } finally {
    if (submitter) submitter.disabled = false;
  }
});

main.addEventListener('click', async event => {
  const target = event.target.closest('[data-action]');
  if (!target) return;
  const { action, value } = target.dataset;
  try {
    if (action === 'check-ai-connection') {
      const status = main.querySelector('#help-ai-check');
      target.disabled = true;
      status.classList.remove('error');
      status.textContent = 'Checking the model connection…';
      try {
        const result = await api('/api/ai/check', { method: 'POST', data: {} });
        status.textContent = `${result.provider || 'Model'} responded successfully. Model ${result.model}.`;
      } catch (error) {
        status.classList.add('error');
        status.textContent = error.message;
      } finally {
        target.disabled = false;
      }
    } else if (action === 'commission') {
      const project = await api(`/api/commission/${value}`, { method: 'POST' });
      location.hash = scopeLink(project);
    } else if (action === 'compare') {
      const selected = state.workspace.candidates.filter(item => state.compare.has(item.id));
      document.querySelector('#comparison').innerHTML = selected.length > 1 ?
        `<div class="grid section">${selected.map(item => `<article class="card"><h3>${e(item.title)}</h3>
        <p>${e(item.premise)}</p><p>${e(item.viewerReward)}</p><p>${e(item.differentiation)}</p>
        <small>${e([item.evidenceStatus, item.estimatedEffort, item.recommendation].filter(Boolean).join(' · '))}</small></article>`).join('')}</div>
        ${selected.length <= 4 ? `<details class="card section"><summary>Merge selected ideas</summary>${deriveForm(selected, 'Save merged idea')}</details>` : ''}`
        : '<p class="muted">Select at least two ideas to compare.</p>';
    } else if (action === 'record-history') {
      state.histories.set(value, await api(`/api/records/${value}/history`));
      const details = target.closest('details');
      details.outerHTML = artifact(state.scope.artifacts.find(item => item.id === value));
      main.querySelector(`form[data-id="${value}"]`)?.closest('details')?.setAttribute('open', '');
    } else if (['save-technique', 'link-starter-technique', 'link-technique'].includes(action)) {
      const entry = action === 'link-technique' ? { id: value } :
        await api('/api/library', { method: 'POST', data: { catalogueIndex: Number(value) } });
      if (action === 'save-technique') location.hash = `#library/${entry.id}`;
      else {
        await api(`/api/library/${entry.id}/attach`, { method: 'POST', data: { scopeId: state.scope.record.id } });
        await render();
        toast('Technique linked.');
      }
    } else if (action === 'answer-history') {
      const rows = await api(`/api/records/${value}/history`);
      const output = main.querySelector(`[data-answer-history="${value}"]`);
      if (output) output.innerHTML = answerHistory(rows);
    } else if (action === 'discuss-answer') {
      const record = state.scope.artifacts.find(item => item.id === value);
      const form = main.querySelector('[data-form="ai"]');
      form.elements.operation.value = 'questionnaire';
      form.elements.operation.dispatchEvent(new Event('change', { bubbles: true }));
      form.querySelectorAll('[name="artifactIds"]').forEach(input => {
        if ([record.id, record.response.questionId].includes(input.value)) input.checked = true;
      });
      form.elements.request.value = `Review the saved response to “${record.title}”. Flag consequential uncertainties and propose a follow-up only if it will help.`;
      form.elements.request.focus();
    } else if (action === 'prefill-search') {
      const query = main.querySelector('form[data-form="queue-search"] [name="query"]');
      query.value = value;
      query.focus();
    } else if (action === 'open-source-record') {
      const panel = main.querySelector(`[data-record="${value}"]`);
      if (panel) {
        panel.open = true;
        panel.querySelector('summary')?.focus();
        panel.scrollIntoView({ block: 'start' });
      }
    } else if (action === 'search-state') {
      const [id, version, state] = value.split('/');
      await api(`/api/search-task/${id}/state`, { method: 'POST', data: { version: Number(version), state } });
      await render();
    } else if (action === 'run-saved-search') {
      const [id, version] = value.split('/');
      target.disabled = true;
      try {
        const result = await api(`/api/search-task/${id}/run`, { method: 'POST', data: { version: Number(version) } });
        await render();
        toast(`Saved ${result.count} metadata ${result.count === 1 ? 'lead' : 'leads'}.`);
      } catch (error) {
        await render();
        throw error;
      } finally {
        target.disabled = false;
      }
    } else if (action === 'review-selection') {
      const form = target.closest('form');
      const editor = form.elements.body;
      const { selectionStart: start, selectionEnd: end } = editor;
      if (!form.elements.includeInAI.checked) throw new Error('Enable AI context for this script to send the passage.');
      if (end <= start || end - start > 12000) throw new Error('Select between 1 and 12,000 characters of script text.');
      const original = editor.value.slice(start, end);
      if (dirty.has(form)) {
        clearTimeout(timers.get(form));
        await saveArtifact(form);
      }
      const aiForm = main.querySelector('[data-form="ai"]');
      aiForm.elements.operation.value = 'script';
      const included = [...aiForm.querySelectorAll('[name="artifactIds"]')].find(input => input.value === value);
      if (included) included.checked = true;
      aiForm.scriptSelection = { artifactId: value, version: Number(form.dataset.version), start, end };
      aiForm.querySelector('#selected-passage').innerHTML = `<div class="script-original">
        <strong>Selected passage</strong><p class="prose">${e(excerpt(original, 320))}</p>
        ${button('clear-selection', 'Clear selection', '', 'quiet')}</div>`;
      aiForm.elements.request.focus();
    } else if (action === 'clear-selection') {
      const form = target.closest('form');
      delete form.scriptSelection;
      form.querySelector('#selected-passage').textContent = '';
    } else if (action === 'restore-record') {
      const [id, version, revision] = value.split('/');
      await api(`/api/records/${id}/restore`, { method: 'POST', data: { version: Number(version), revision: Number(revision) } });
      state.histories.set(id, await api(`/api/records/${id}/history`));
      await render();
    } else if (action === 'rollback-method') {
      await api(`/api/methodology/${state.document.id}`, { method: 'POST', data: { hash: value, expectedHash: state.document.activeHash } });
      await render();
    } else if (action === 'view-revision') {
      const revision = await api(`/api/methodology/${state.document.id}/revisions/${value}`);
      const output = main.querySelector(`[data-revision="${value}"]`);
      if (output) output.innerHTML = textarea('snapshot', 'Revision Markdown', revision.content, 'class="editor" readonly');
    } else if (action === 'save-source') {
      await create('artifact', state.research[Number(value)], state.scope.record.id);
      toast('Source lead saved.');
      await render();
    } else if (action === 'open-media-library') {
      const result = await api('/api/media');
      const out = document.querySelector('#media-library');
      if (out) {
        const localHashes = new Set(out.dataset.local.split(','));
        out.innerHTML = reusableAssets(result.filter(item => !localHashes.has(item.media.hash)));
      }
    } else if (action === 'view-source-text') {
      const source = await api(`/api/sources/${value}`);
      const editor = target.closest('details')?.querySelector('textarea');
      if (source && editor) editor.value = source.text;
    } else if (action === 'view-evidence-revision') {
      const [id, index] = value.split('/');
      const claim = state.scope.artifacts.find(item => item.id === id);
      const entry = claim.evidence[Number(index)];
      const source = await api(`/api/sources/${entry.sourceId}?version=${entry.sourceVersion}`);
      const output = main.querySelector(`[data-quote="${value}"]`);
      if (output) output.innerHTML = textarea('snapshot', 'Read-only source revision', source?.text, 'class="editor" readonly');
    } else if (action === 'remove-evidence') {
      const [id, version, index] = value.split('/');
      await api(`/api/evidence/${id}`, { method: 'DELETE', data: { version: Number(version), index: Number(index) } });
      await render();
    } else if (action === 'analytics-template') {
      const header = ['start_date', 'end_date', 'collected_at', 'segment', ...Object.keys(state.workspace.analyticsMetrics)];
      exportFile('analytics-template.csv', header.join(',') + '\r\n', 'text/csv');
    } else if (action === 'cancel') {
      running?.abort();
    } else if (action === 'print') {
      print();
    } else if (action === 'export-script') {
      const rows = orderScenes(state.scope.artifacts.filter(item => item.type === 'script'));
      exportFile('script.md', rows.map(item => `## ${item.title}\n\n${item.body}`).join('\n\n'));
    } else if (action === 'export-csv') {
      const records = state.scope.artifacts;
      const cell = value => {
        const text = String(value ?? '');
        const safe = /^[\s]*[=+@-]/.test(text) ? `'${text}` : text;
        return `"${safe.replaceAll('"', '""')}"`;
      };
      const production = value === 'production';
      const rows = production ? records.filter(item => item.type === 'shot') :
        records.filter(item => tabTypes[value].includes(item.type));
      const header = production ? 'Scene,Shot,Setup,Framing,Location,Lighting,Props,Action,Audio,Start,Duration,Priority,Status,Asset'
        : 'Type,Title,Content,Status';
      const lines = rows.map(item => {
        const shot = item.production || {};
        const recordTitle = id => records.find(record => record.id === id)?.title;
        return (production ? [recordTitle(shot.sceneId), item.title, shot.setup, shot.framing, shot.location,
          shot.lighting, shot.props, item.body, shot.sound, shot.start, shot.duration, shot.priority, shot.progress,
          recordTitle(shot.assetId)] : [item.type, item.title, item.body, item.status]).map(cell).join(',');
      });
      exportFile(`${value}.csv`, [header, ...lines].join('\r\n'), 'text/csv');
    }
  } catch (error) {
    toast(error.message, true);
  }
});

main.addEventListener('input', event => {
  const target = event.target;
  if (target.id === 'catalogue-search') {
    state.filter = target.value;
    document.querySelector('#candidate-list').innerHTML = candidateList(state.workspace.candidates);
  }
  if (target.id === 'library-search') {
    main.querySelector('#library-matches').innerHTML = libraryCards(state.library.entries, target.value);
  }
  if (target.name === 'compare') {
    if (target.checked) state.compare.add(target.value);
    else state.compare.delete(target.value);
  }
  if (target.matches('[data-autosave]')) {
    const form = target.form;
    dirty.add(form);
    clearTimeout(timers.get(form));
    timers.set(form, setTimeout(async () => {
      try {
        await saveArtifact(form);
        toast('Script saved.');
      } catch (error) {
        toast(error.message, true);
      }
    }, 900));
  }
});

main.addEventListener('change', event => {
  const target = event.target;
  if (target.name !== 'operation' || target.form?.dataset.form !== 'ai') return;
  const included = new Set(contextRecordIds(state.scope.artifacts, target.value));
  if (target.form.scriptSelection && target.value === 'script') included.add(target.form.scriptSelection.artifactId);
  target.form.querySelectorAll('[name="artifactIds"]').forEach(input => { input.checked = included.has(input.value); });
});

window.addEventListener('beforeunload', event => {
  if (dirty.size) event.preventDefault();
});
window.addEventListener('hashchange', async () => {
  const [page, id] = path();
  if (page === 'help' && state.page === 'help') {
    navigateHelp(id);
    return;
  }
  for (const form of dirty) {
    clearTimeout(timers.get(form));
    try {
      await saveArtifact(form);
    } catch (error) {
      toast(`Unsaved script: ${error.message}`, true);
      return;
    }
  }
  await render({ focus: true });
});
await render();
