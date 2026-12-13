import { z } from 'zod';

const uuid = z.uuid();
const revision = z.number().int().positive();
const short = z.string().trim().max(700).default('');
const answerText = z.string().max(12000);
export const questionTypes = ['text', 'markdown', 'single', 'multiple', 'number', 'scale', 'records', 'comparison', 'entries'];
export const answerStates = ['answered', 'undecided', 'not applicable', 'dismissed'];
export const searchProviders = ['crossref', 'youtube'];
export const branchOperators = ['answered', 'matches'];
const branch = z.object({
  questionId: uuid, operator: z.enum(branchOperators), value: short
}).refine(condition => condition.operator !== 'matches' || condition.value.length, 'Enter the value that reveals this question.');

export const questionDraft = z.object({
  format: z.enum(questionTypes).default('text'),
  options: z.array(z.string().trim().min(1).max(180)).max(16).default([]),
  example: short,
  optional: z.boolean().default(true)
}).refine(value => !['single', 'multiple'].includes(value.format) ||
  value.options.length > 1 && new Set(value.options).size === value.options.length, 'Enter at least two distinct choices.');

export const questionDefinition = questionDraft.safeExtend({ branch: branch.nullish() });

const comparison = z.object({ first: answerText, second: answerText, assessment: answerText });
export const answerValue = z.union([answerText, z.number(), z.array(answerText).max(30), comparison]);
export const questionnaireResponse = z.object({
  questionId: uuid, questionVersion: revision, state: z.enum(answerStates), value: answerValue.optional()
});
export const answerInput = questionnaireResponse.extend({
  notes: answerText.default(''), expectedVersion: revision.nullable().default(null), includeInAI: z.boolean().default(true)
});

export const searchDraft = z.object({
  query: z.string().trim().min(1).max(300), provider: z.enum(searchProviders)
});
export const searchTask = searchDraft.extend({
  state: z.enum(['queued', 'searched', 'failed', 'closed']).default('queued'),
  resultIds: z.array(uuid).max(30).default([]),
  triedAt: z.iso.datetime().optional(), error: short
});
export const searchInput = searchDraft.extend({ notes: answerText.default('') });

export const competitionReview = z.object({
  access: z.enum(['Metadata', 'Transcript', 'Viewed coverage', 'Read coverage']).default('Metadata'),
  premise: short, audience: short, investigation: short, narrative: short, comedy: short, evidence: short,
  originality: z.enum(['Undecided', 'Subject', 'Investigation', 'Experiment', 'Interpretation', 'Presentation']).default('Undecided'),
  opportunity: short
});
