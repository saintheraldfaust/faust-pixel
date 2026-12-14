import { badge, e, field, link, optionList, select, textarea } from './ui.js';

function citations(review, records) {
  const titles = new Map(records.map(item => [item.id, item.title]));
  return review.evidenceVersions.map(item =>
    `<li>${e(titles.get(item.id) || item.id)} <small>· revision ${item.version}</small></li>`).join('');
}

export function reviewDetails(review, records) {
  return `<div class="record">${badge(review.status)}
    ${review.premise ? `<p class="prose">${e(review.premise)}</p>` : ''}
    ${review.uncertainties ? `<p class="prose"><strong>Open questions</strong>\n${e(review.uncertainties)}</p>` : ''}
    ${review.evidenceVersions.length ? `<ul>${citations(review, records)}</ul>` : '<p><small>No evidence records selected.</small></p>'}
  </div>`;
}

export function screeningPanel(candidate, records, config) {
  const evidence = records.filter(record => config.screeningEvidenceTypes.includes(record.type));
  const history = records.filter(record => record.screening?.candidateId === candidate.id);
  return `<section class="card"><h2>Editorial screening</h2>
    <p class="prose">${e(candidate.premise)}</p>
    <div class="row">${link(`#candidate/${candidate.id}/research`, 'Queue searches and review sources')}
      ${link(`#candidate/${candidate.id}`, 'Open commissioning')}</div>
    ${evidence.length ? `<p><small>${evidence.length} evidence records available. Review their status before deciding.</small></p>` :
      '<p><small>No evidence records are saved for this candidate yet.</small></p>'}
    ${candidate.status !== 'commissioned' ? `<details class="record"><summary>Record a decision</summary>
    <form data-form="screen-decision">
      ${select('status', 'Editorial decision', optionList(config.screeningStatuses, candidate.status === 'captured' ? 'researching' : candidate.status))}
      ${textarea('reason', 'Reason for the decision', '', 'required maxlength="12000"')}
      ${textarea('premise', 'Revised premise, if needed', '', 'maxlength="12000"')}
      ${textarea('uncertainties', 'Open questions', '', 'maxlength="4000"')}
      ${evidence.length ? `<label class="field">Reviewed evidence
        <select name="evidenceIds" multiple size="4">${optionList(evidence.map(record =>
          [record.id, `${record.title} · ${record.status}`]))}</select></label>` : ''}
      <div><button>Save decision</button></div>
    </form></details>` : ''}
    ${history.map(item => `<details class="record"><summary>${e(item.screening.status)} · ${e(new Date(item.createdAt).toLocaleDateString())}</summary>
      <p class="prose">${e(item.body)}</p><small>Previous premise</small><p class="prose">${e(item.screening.originalPremise)}</p>
      ${reviewDetails(item.screening, records)}</details>`).join('')}
  </section>`;
}
