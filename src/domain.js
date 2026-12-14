import { z } from 'zod';
import { screening, screeningDraft } from './editorial-schema.js';
import { outlineData, referenceData, techniqueData } from './reference-schema.js';
import { runningJoke, storyBeat, storyLink } from './story-schema.js';
import { lessonOrigin, retrospectiveData } from './retrospective-schema.js';
import {
  competitionReview, questionDefinition, questionDraft, questionnaireResponse, searchDraft, searchTask
} from './inquiry-schema.js';
import {
  analyticsSchema, assetDetailsSchema, evidenceSchema, mediaSchema, productionSchema, publicationSchema, sourceTextSchema
} from './studio-schema.js';

export const pillars = {
  'an-idiot-explains': 'An Idiot Explains',
  'experimental-projects': 'Experimental Projects',
  'creative-diaries': 'Creative Diaries',
  'personal-essays': 'Personal Essays',
  'practical-knowledge': 'Practical Knowledge'
};

export const operations = {
  discover: 'Discover distinct premises using several suitable discovery routes. Screen and return up to four strong candidates per pillar. Name the concrete event or investigation, audience entry point, payoff, alternatives, feasibility, proposed follow-up and evidence status. Use accurate, differentiated promises.',
  questionnaire: 'Ask up to three specific adaptive questions about the current premise, mode and unresolved decisions. Use existing answers to skip resolved questions, identify dependencies, and request the minimum missing information. Give the reason for each question and identify relevant methodology sections.',
  premise: 'Compare genuinely different premises and the evidence or undertaking each promises. Apply the applicable editorial screening and commissioning criteria. Identify critical weaknesses and alternatives.',
  screening: 'Review this candidate against its pillar’s editorial criteria and the selected research. Recommend keeping it on the shortlist, researching, testing, clarifying, postponing or rejecting it. Consider an alternative premise only if the evidence or undertaking warrants it.',
  research: 'Build a dossier around the central question. Separate claims and their support, qualifications, alternatives and access limitations. Use only supplied source IDs and propose precise verification queries for unresolved leads.',
  competition: 'Compare actual supplied references and assess substantive differentiation. Identify related queries and comparison criteria where only metadata or no coverage is available.',
  relationships: 'Map related mechanisms, competing explanations, analogies and potential independent premises. Explain and label the nature of each relationship.',
  experiment: 'Design an applicable experiment, demonstration or build test. Include hypothesis, variables, baseline, procedure, measures, possible outcomes, interpretation and limits. Label planned results separately from observed data.',
  comedy: 'Develop comic perspectives grounded in the premise or real observations. Use saved setups, payoffs and recurring jokes to examine variation, escalation and visual timing.',
  narrative: 'Suggest alternate structures and concrete beats, turning points, reveals and an earned ending. Preserve known events. Consider saved beat purposes, links and diagnostics in relation to what the work promises.',
  script: 'Offer reviewable suggestions for the supplied passage or draft. Preserve voice and facts. Provide proposed wording as separate suggestions and identify the passage each would change.',
  production: 'Translate the selected material into shot sequences, cues, visuals, sound, assets and editing choices. Explain what each shot or model communicates and identify needed footage.',
  packaging: 'Propose substantively different title and thumbnail pairs with an accurate audience promise. Explain the tradeoffs and any limits the title must communicate.',
  publication: 'Prepare channel-specific publication copy and a factual publication checklist. Keep actual dates and outcomes tied to recorded data.',
  retrospective: 'Review dated analytics and creator feedback. Identify uncertainty, plausible explanations and decisions to test. Treat proposed durable preferences as suggestions.',
  chat: 'Answer the creator’s immediate request in the context of the active workspace. Propose specific actions where appropriate. Preserve the distinction between a suggestion and a decision.'
};

export const artifactTypes = [
  'note', 'question', 'answer', 'premise', 'source', 'claim', 'experiment', 'observation',
  'dataset', 'competitor', 'relationship', 'reference', 'technique', 'comedy', 'beat',
  'script', 'cue', 'shot', 'asset', 'edit', 'title', 'thumbnail', 'publication',
  'analytics', 'retrospective', 'decision', 'feedback', 'search-task', 'candidate-review', 'reference-note',
  'story-link', 'running-joke', 'memory-lesson'
];
export const candidateStates = ['captured', 'researching', 'shortlisted', 'needs experiment',
  'needs clarification', 'postponed', 'rejected', 'archived'];
export const stages = ['Conception', 'Research', 'Comedy', 'Narrative', 'Script',
  'Production', 'Packaging', 'Publication', 'Retrospective'];
const modes = ['Quick', 'Standard', 'Deep'];
export const identifier = z.uuid();
const scriptSelection = z.object({
  artifactId: identifier, version: z.number().int().positive(),
  start: z.number().int().nonnegative(), end: z.number().int().positive()
}).refine(selection => selection.end > selection.start && selection.end - selection.start <= 12_000,
  'Choose a script selection between 1 and 12,000 characters.');
const scriptPatch = z.object({
  artifactId: identifier, version: z.number().int().positive(),
  start: z.number().int().nonnegative(), end: z.number().int().positive(),
  original: z.string().min(1).max(12_000)
});
export const pillar = z.enum(Object.keys(pillars));
export const title = z.string().trim().min(1).max(300);
export const prose = z.string().max(160_000);
const paragraph = z.string().trim().min(1).max(12_000);
const shortList = z.array(paragraph).max(16).default([]);
const optional = z.string().max(12_000).default('');
const evidenceStates = ['unverified', 'metadata only', 'accessed', 'established',
  'conditional', 'contested', 'preliminary', 'speculative', 'philosophical', 'observed'];
const url = z.url({ protocol: /^https?$/ });
const pillarFields = {
  primaryPillar: pillar,
  secondaryPillars: z.array(pillar).max(4).default([])
};

export const generatedCandidate = z.object({
  title, premise: paragraph, rawObservation: optional, discoveryMethod: optional,
  audienceEntryPoint: optional, centralTensionOrUndertaking: optional, viewerReward: optional,
  creatorFit: optional, premiseVariants: shortList, titleCandidates: shortList,
  researchQuestions: shortList, sourceIds: z.array(identifier).max(20).default([]),
  differentiation: optional, experimentOrActivity: optional, narrativePossibilities: shortList,
  comicPossibilities: shortList, visualOpportunities: shortList, productionConstraints: optional,
  estimatedEffort: optional, formatOptions: shortList, risksAndUncertainties: shortList,
  recommendation: optional, evidenceStatus: z.enum(['unverified', 'has source leads']).default('unverified'),
  editorialRatings: z.array(z.object({
    criterion: title, score: z.number().int().min(0).max(5), rationale: optional
  })).max(20).default([])
});

export const schemas = {
  session: z.object({
    title: title.default('Open discovery'), brief: prose.default(''),
    pillars: z.array(pillar).min(1).max(5).refine(items => new Set(items).size === items.length),
    mode: z.enum(modes).default('Standard'),
    discoveryMode: z.enum(['Open exploration', 'Territory research', 'Pillar catalogue',
      'Observation development', 'Project spin-offs', 'Cross-disciplinary synthesis',
      'Time-boxed challenge', 'Reference study']).default('Open exploration')
  }),
  project: z.object({
    title, premise: prose.default(''), ...pillarFields, mode: z.enum(modes).default('Standard'),
    stage: z.enum(stages).default('Conception'), constraints: prose.default(''),
    allowAI: z.boolean().default(true), candidateId: identifier.optional()
  }),
  candidate: generatedCandidate.extend({
    ...pillarFields, status: z.enum([...candidateStates, 'commissioned']).default('captured'),
    relatedCandidateIds: z.array(identifier).max(30).default([]),
    derivedFromIds: z.array(identifier).max(4).default([]), editorialNote: optional,
    projectId: identifier.optional(), runId: identifier.optional()
  }),
  artifact: z.object({
    title, type: z.enum(artifactTypes), body: prose.default(''), url: url.nullish(),
    status: z.enum(evidenceStates).default('unverified'),
    relatedIds: z.array(identifier).max(30).default([]),
    includeInAI: z.boolean().default(true),
    media: mediaSchema.optional(), assetDetails: assetDetailsSchema.nullish(),
    production: productionSchema.nullish(), publication: publicationSchema.nullish(),
    analytics: analyticsSchema.nullish(), sourceText: sourceTextSchema.optional(),
    question: questionDefinition.nullish(), response: questionnaireResponse.optional(),
    searchTask: searchTask.optional(), competition: competitionReview.nullish(),
    screening: screening.optional(),
    reference: referenceData.nullish(), technique: techniqueData.nullish(), outline: outlineData.optional(),
    libraryId: identifier.optional(),
    story: storyBeat.nullish(), storyLink: storyLink.optional(), runningJoke: runningJoke.optional(),
    retrospective: retrospectiveData.optional(),
    evidence: z.array(evidenceSchema).max(40).optional(),
    source: z.object({ provider: title, retrievedAt: z.iso.datetime(), access: title }).optional()
  }),
  memory: z.object({
    title, body: paragraph, pillar: pillar.nullish(),
    operation: z.enum(Object.keys(operations)).nullish(),
    status: z.enum(['proposed', 'approved', 'retired']).default('proposed'), origin: lessonOrigin.optional()
  }),
  suggestion: z.object({
    title, body: paragraph, type: z.enum(artifactTypes), runId: identifier,
    targetId: identifier.optional(), status: z.enum(['proposed', 'accepted', 'rejected']).default('proposed'),
    reason: prose.default(''), acceptedArtifactId: identifier.optional(), scriptPatch: scriptPatch.optional(),
    question: questionDraft.optional(), search: searchDraft.optional(), screening: screening.optional(), lesson: lessonOrigin.optional()
  })
};

export const result = z.object({
  summary: paragraph, suggestions: z.array(z.object({
    title, body: paragraph, type: z.enum(artifactTypes), question: questionDraft.optional(), search: searchDraft.optional(),
    review: screeningDraft.optional(), retrospectiveId: identifier.optional()
  }).refine(item => item.type !== 'search-task' || item.search, 'A search suggestion needs a query and provider.')
    .refine(item => item.type !== 'candidate-review' || item.review, 'An editorial review needs a proposed decision.')
    .refine(item => item.type !== 'memory-lesson' || item.retrospectiveId, 'A lesson requires a saved retrospective.')).max(16).default([]),
  uncertainties: shortList
});
export const discoveryResult = z.object({
  summary: paragraph, candidates: z.array(generatedCandidate).max(4), uncertainties: shortList
});
export const runRequest = z.object({
  scopeId: identifier, operation: z.enum(Object.keys(operations)), request: prose.default(''),
  artifactIds: z.array(identifier).max(30).optional(), selection: scriptSelection.optional()
});
export const recordInput = z.object({
  kind: z.enum(['session', 'project', 'candidate', 'artifact', 'memory']),
  scopeId: identifier.nullish(), data: z.unknown()
});

export function parse(schema, value) {
  const parsed = schema.safeParse(value);
  if (parsed.success) return parsed.data;
  throw new AppError(400, parsed.error.issues.map(issue =>
    `${issue.path.join('.') || 'Input'}: ${issue.message}`).join(' | '));
}

export class AppError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
