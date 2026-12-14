import { badge, button, checkbox, e, field, optionList, select, textarea } from './ui.js';
import { inspectStory, isStoryNode, storyNodes } from './story-analysis.js';

export function storyFields(item, records, config) {
  if (!isStoryNode(item)) return '';
  const beat = item.story || {};
  return `<fieldset><legend>Beat details</legend><div class="grid">
    ${field('beatOrder', 'Beat order', beat.order, 'type="number" min="0" step="1"')}
    ${select('beatRole', 'Function', optionList(config.storyRoles, beat.role))}
    ${select('beatScript', 'Script section', optionList([['', 'Unlinked'], ...records.filter(record => record.type === 'script')
      .map(record => [record.id, record.title])], beat.scriptId))}
    </div>${field('beatPurpose', 'What is the audience expecting here?', beat.purpose)}
    ${field('beatChange', 'What changes?', beat.change)}</fieldset>`;
}

export function storyChanges(values, type) {
  if (!['beat', 'comedy'].includes(type)) return {};
  return { story: {
    order: values.beatOrder ? Number(values.beatOrder) : null, role: values.beatRole, purpose: values.beatPurpose,
    change: values.beatChange, scriptId: values.beatScript || null
  } };
}

function linkForm(record, nodes, config) {
  const relation = record?.storyLink || {};
  const choices = [['', 'Select a beat'], ...nodes.map(item => [item.id, item.title])];
  return `<form data-form="story-link" data-id="${record?.id || ''}" data-version="${record?.version || ''}">
    <div class="grid">${select('linkKind', 'Relationship', optionList(config.storyLinkKinds, relation.kind))}
      ${select('fromId', 'Earlier beat', optionList(choices, relation.fromId))}
      ${select('toId', 'Later beat', optionList(choices, relation.toId))}</div>
    ${textarea('body', 'How do they connect?', record?.body)}
    <div>${checkbox('active', 'Active link', 'yes', relation.active ?? true)}</div>
    <div><button>${record ? 'Save relationship' : 'Link beats'}</button></div>
  </form>`;
}

function jokeForm(record, nodes) {
  const joke = record?.runningJoke || {};
  return `<form data-form="running-joke" data-id="${record?.id || ''}" data-version="${record?.version || ''}">
    ${field('title', 'Running joke', record?.title, 'required maxlength="300"')}
    ${textarea('body', 'Comic premise or rule', record?.body)}
    <label class="field">Occurrences, in beat order<select multiple size="5" name="occurrenceIds">${nodes.map(node =>
      `<option value="${node.id}" ${joke.occurrenceIds?.includes(node.id) ? 'selected' : ''}>${e(node.title)}</option>`).join('')}</select></label>
    ${field('escalation', 'How does it vary or escalate?', joke.escalation)}
    ${field('finalPayoff', 'What is the final payoff?', joke.finalPayoff)}
    <div>${checkbox('active', 'Active joke', 'yes', joke.active ?? true)}</div>
    <div><button>${record ? 'Save running joke' : 'Track joke'}</button></div>
  </form>`;
}

export function storyWorkshop(tab, records, config) {
  const nodes = storyNodes(records);
  const links = records.filter(record => record.storyLink);
  const jokes = records.filter(record => record.runningJoke);
  const name = id => nodes.find(node => node.id === id)?.title || 'Unavailable beat';
  const diagnostics = inspectStory(records);
  const relevant = nodes.filter(node => tab === 'comedy' ? node.type === 'comedy' : node.type === 'beat');
  return `<section class="card"><h2>${tab === 'comedy' ? 'Comedy development' : 'Narrative beat board'}</h2>
    ${relevant.length ? `<ol class="story-board">${relevant.map(node => `<li class="record">
      <div class="row">${button('open-source-record', node.title, node.id, 'quiet')}
        ${node.story?.order != null ? badge(node.story.order) : ''}${node.story ? badge(node.story.role) : ''}</div>
      ${node.story?.purpose ? `<p class="prose">${e(node.story.purpose)}</p>` : ''}
      ${node.story?.change ? `<p><small>${e(node.story.change)}</small></p>` : ''}</li>`).join('')}</ol>` :
      '<p class="muted">Add beats in the record editor to build this sequence.</p>'}
    ${nodes.length > 1 ? `<details class="record"><summary>Connect a setup, payoff or callback</summary>${linkForm(null, nodes, config)}</details>` : ''}
    ${links.map(record => `<details class="record"><summary>${e(name(record.storyLink.fromId))} → ${e(name(record.storyLink.toId))}
      <small>· ${e(record.storyLink.kind)}${record.storyLink.active ? '' : ' · archived'}</small></summary>
      ${linkForm(record, nodes, config)}</details>`).join('')}
  </section>
  ${tab === 'comedy' ? `<section class="card"><h2>Running jokes</h2>
    ${jokes.map(record => `<details class="record"><summary>${e(record.title)} <small>· ${record.runningJoke.occurrenceIds.length} occurrences
      ${record.runningJoke.active ? '' : ' · archived'}</small></summary>
      <ol>${nodes.filter(node => record.runningJoke.occurrenceIds.includes(node.id)).map(node => `<li>${e(node.title)}</li>`).join('')}</ol>
      ${jokeForm(record, nodes)}</details>`).join('')}
    <details class="record"><summary>Track a running joke</summary>${jokeForm(null, nodes)}</details></section>` : ''}
  ${diagnostics.length ? `<section class="card"><h2>Beat diagnostics</h2>
    ${diagnostics.map(issue => `<div class="record">${badge(issue.type)} <p>${e(issue.text)}</p></div>`).join('')}</section>` : ''}`;
}
