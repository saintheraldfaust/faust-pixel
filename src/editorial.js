import { AppError, parse } from './domain.js';
import { screeningEvidenceTypes, screeningInput } from './editorial-schema.js';

export function screeningRecords(records) {
  return records.filter(item => screeningEvidenceTypes.includes(item.type))
    .map(({ id, version }) => ({ id, version }));
}

export function publishScreening(store, candidate, input, proposal) {
  const { version, reason, ...draft } = parse(screeningInput, input);
  if (candidate.kind !== 'candidate' || candidate.status === 'commissioned') {
    throw new AppError(409, 'Choose an uncommissioned candidate for this editorial review.');
  }
  if (candidate.version !== version) throw new AppError(409, 'The premise changed. Review the current candidate before saving a decision.');
  const available = new Map(screeningRecords(store.artifacts(candidate)).map(item => [item.id, item]));
  const approvedVersions = new Map(proposal?.screening?.evidenceVersions.map(item => [item.id, item.version]));
  const evidenceIds = [...new Set(draft.evidenceIds)];
  const evidenceVersions = evidenceIds.map(id => {
    const item = available.get(id);
    if (!item) throw new AppError(400, 'Select evidence from this candidate’s research workspace.');
    if (proposal && approvedVersions.get(id) !== item.version) {
      throw new AppError(409, 'The cited evidence changed after the proposal. Request a fresh screening or record your own decision.');
    }
    return item;
  });
  const previousPremise = candidate.premise;
  const decision = store.create('artifact', candidate.id, {
    type: 'decision', title: 'Editorial screening', body: reason,
    screening: { ...draft, evidenceIds, evidenceVersions, candidateId: candidate.id,
      candidateVersion: candidate.version, originalPremise: previousPremise },
    relatedIds: [...evidenceIds, ...(proposal ? [proposal.id] : [])]
  });
  store.update(candidate.id, {
    premise: draft.premise || previousPremise,
    premiseVariants: draft.premise && draft.premise !== previousPremise
      ? [...new Set([previousPremise, ...candidate.premiseVariants])].slice(0, 16) : candidate.premiseVariants,
    status: draft.status, editorialNote: reason
  }, version);
  return decision;
}
