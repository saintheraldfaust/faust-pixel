import { z } from 'zod';

export const screeningStatuses = ['shortlisted', 'researching', 'needs experiment', 'needs clarification', 'postponed', 'rejected'];
export const screeningEvidenceTypes = ['source', 'claim', 'competitor', 'experiment', 'observation'];
const recordId = z.uuid();
const version = z.number().int().positive();
export const screeningDraft = z.object({
  status: z.enum(screeningStatuses),
  premise: z.string().trim().max(12000).default(''),
  evidenceIds: z.array(recordId).max(20).default([]),
  uncertainties: z.string().trim().max(4000).default('')
});
const screeningVersion = z.object({ id: recordId, version });
export const screening = screeningDraft.extend({
  candidateId: recordId, candidateVersion: version,
  evidenceVersions: z.array(screeningVersion).max(20).default([]),
  originalPremise: z.string().max(12000)
});
export const screeningInput = screeningDraft.extend({
  version, reason: z.string().trim().min(1).max(12000)
});
