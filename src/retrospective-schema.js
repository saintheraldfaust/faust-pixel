import { z } from 'zod';

const id = z.uuid();
const version = z.number().int().positive();
const prose = z.string().max(12000).default('');

export const retrospectiveTopics = {
  intention: 'Did the finished video fulfil your intention?',
  enjoyment: 'What did you enjoy making?',
  difficulty: 'What was difficult or surprising?',
  technique: 'What technique did you try?',
  audience: 'What did viewers respond to, and what evidence supports that?',
  adjustment: 'What would you change next time?',
  repeat: 'What would you repeat?',
  futureIdeas: 'What new ideas did the work produce?'
};
export const retrospectiveNotes = z.object(Object.fromEntries(Object.keys(retrospectiveTopics).map(key => [key, prose])));
const reportShape = {
  publicationId: id, satisfaction: z.number().int().min(1).max(5).nullish(), notes: retrospectiveNotes
};
export const retrospectiveInput = z.object({
  ...reportShape, snapshotIds: z.array(id).max(30).default([]),
  id: id.optional(), version: version.optional(), includeInAI: z.boolean().default(true),
  refreshEvidence: z.boolean().default(false)
});
export const retrospectiveData = z.object({
  ...reportShape, publicationVersion: version,
  snapshots: z.array(z.object({ id, version })).max(30)
});
export const lessonOrigin = z.object({
  projectId: id, retrospectiveId: id, retrospectiveVersion: version, runId: id.optional()
});
