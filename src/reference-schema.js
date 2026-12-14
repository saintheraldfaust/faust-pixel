import { z } from 'zod';

export const referenceFormats = ['Video', 'Film', 'Episode', 'Book', 'Article', 'Interview', 'Demonstration', 'Visual reference', 'Other'];
export const referenceAccess = ['Metadata', 'Transcript', 'Watched or read', 'Creator observation'];
export const outlineKinds = ['Opening', 'Expectation', 'Beat', 'Reveal', 'Setup', 'Payoff', 'Running joke', 'Escalation',
  'Visual gag', 'Reaction', 'Sound', 'Edit', 'Transition', 'Resolution', 'Technique', 'Observation'];
export const techniqueOperations = ['discover', 'premise', 'research', 'experiment', 'comedy', 'narrative',
  'script', 'production', 'packaging', 'retrospective'];
const short = z.string().trim().max(500).default('');
export const referenceData = z.object({
  format: z.enum(referenceFormats).default('Other'), access: z.enum(referenceAccess).default('Metadata'),
  credit: short, tags: z.array(z.string().trim().min(1).max(60)).max(16).default([])
});
export const techniqueData = z.object({
  operations: z.array(z.enum(techniqueOperations)).max(10).default([]),
  exercise: z.string().max(6000).default(''), credit: short, referenceId: z.uuid().nullish()
});
export const outlineData = z.object({
  kind: z.enum(outlineKinds), at: z.number().min(0).max(24 * 3600).nullish(),
  end: z.number().min(0).max(24 * 3600).nullish(), locator: short,
  access: z.enum(referenceAccess).default('Creator observation')
}).refine(item => item.end == null || (item.at != null && item.end >= item.at), 'The observation must end at or after its start.');
