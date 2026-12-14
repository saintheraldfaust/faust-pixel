import { badge, checkbox, e, field, link, optionList, select, textarea } from './ui.js';

function reviewForm(publication, snapshots, item, config) {
  const review = item?.retrospective;
  const selected = new Set(review?.snapshots.map(snapshot => snapshot.id));
  const satisfaction = review ? review.satisfaction : publication.publication?.satisfaction;
  return `<form data-form="retrospective" data-publication="${publication.id}"
    data-id="${item?.id || ''}" data-version="${item?.version || ''}">
    ${select('satisfaction', 'Creator satisfaction', optionList([['', 'Unrated'],
      ...[1, 2, 3, 4, 5].map(value => [String(value), `${value} out of 5`])], satisfaction != null ? String(satisfaction) : ''))}
    ${snapshots.length ? `<label class="field">Reporting snapshots<select name="snapshots" multiple size="4">${snapshots.map(record => {
      const { start, end, collectedAt, segment } = record.analytics;
      return `<option value="${record.id}" ${selected.has(record.id) ? 'selected' : ''}>
        ${e(start)} to ${e(end)} · Collected ${e(collectedAt)}${segment ? ` · ${e(segment)}` : ''}</option>`;
    }).join('')}</select></label>` : '<small>No dated analytics have been saved for this publication.</small>'}
    ${Object.entries(config.retrospectiveTopics).map(([key, title]) => textarea(key, title, review?.notes[key], 'maxlength="12000"')).join('')}
    <div class="stack">
      ${checkbox('includeInAI', 'Include this review in AI context', 'yes', item?.includeInAI ?? true)}
      ${item ? checkbox('refreshEvidence', 'Use the latest revisions of linked evidence', 'yes') : ''}
    </div>
    <div><button>${item ? 'Save review revision' : 'Save retrospective'}</button></div>
  </form>`;
}

export function retrospectiveData(data, values, form, topics) {
  return {
    publicationId: form.dataset.publication, id: form.dataset.id || undefined,
    version: form.dataset.version ? Number(form.dataset.version) : undefined,
    snapshotIds: data.getAll('snapshots'), satisfaction: values.satisfaction ? Number(values.satisfaction) : null,
    notes: Object.fromEntries(Object.keys(topics).map(key => [key, values[key]])),
    includeInAI: data.has('includeInAI'), refreshEvidence: data.has('refreshEvidence')
  };
}

function evidenceList(review, metrics) {
  return `<div class="record"><p><small>${e(review.publication.title)} · Publication revision ${review.publication.version}
    ${review.publication.publishedAt ? ` · Published ${e(review.publication.publishedAt)}` : ''}</small></p>
    ${review.satisfaction ? badge(`Creator satisfaction ${review.satisfaction}/5`) : ''}
    ${review.snapshots.map(item => `<div class="record">
      <strong>${e(item.start)} to ${e(item.end)}</strong>
      <div><small>Collected ${e(item.collectedAt)} · Snapshot revision ${item.version}
        ${item.ageAtStart != null ? ` · Days ${item.ageAtStart} to ${item.ageAtEnd} since publication` : ''}
        ${item.segment ? ` · ${e(item.segment)}` : ''}</small></div>
      <dl class="metrics">${Object.entries(item.metrics).map(([key, value]) =>
        `<div><dt>${e(metrics[key])}</dt><dd>${e(value.toLocaleString())}</dd></div>`).join('')}</dl>
    </div>`).join('')}
  </div>`;
}

export function retrospectivePanel(scope, config) {
  const project = scope.record;
  const publications = scope.artifacts.filter(item => item.type === 'publication' && item.scopeId === project.id);
  if (!publications.length) return `<section class="card"><h2>Creative retrospective</h2>
    <p>Add a publication record to review it.</p>${link(`#project/${project.id}/publication`, 'Open Publication')}</section>`;
  return `<section class="card"><h2>Creative retrospectives</h2>
    ${publications.map(publication => {
      const snapshots = scope.artifacts.filter(item => item.type === 'analytics' && item.analytics?.publicationId === publication.id);
      const reviews = scope.retrospectives.filter(item => item.publication.id === publication.id);
      return `<section class="record"><h3>${e(publication.title)}</h3>
      ${reviews.map(review => {
        const record = scope.artifacts.find(item => item.id === review.id);
        return `<details class="record"><summary>Review · revision ${review.version}</summary>
          ${evidenceList(review, config.analyticsMetrics)}
          ${Object.entries(review.notes).filter(([, text]) => text.trim()).map(([key, text]) =>
            `<div class="record"><strong>${e(config.retrospectiveTopics[key])}</strong><p class="prose">${e(text)}</p></div>`).join('')}
          <details class="record"><summary>Edit reflection</summary>${reviewForm(publication, snapshots, record, config)}</details>
          <details class="record"><summary>Propose a reusable lesson</summary>
            <form data-form="retrospective-lesson" data-id="${review.id}">
              ${field('title', 'Lesson title', '', 'required maxlength="300"')}
              ${textarea('body', 'Lesson and conditions for using it', '', 'required maxlength="12000"')}
              ${select('scope', 'Applies to', optionList([['pillar', config.pillars[project.primaryPillar]], ['all', 'All pillars']]))}
              <div><button>Send to Knowledge for approval</button></div>
            </form>
          </details>
        </details>`;
      }).join('')}
      <details class="record"><summary>Add retrospective</summary>${reviewForm(publication, snapshots, null, config)}</details></section>`;
    }).join('')}
  </section>`;
}
