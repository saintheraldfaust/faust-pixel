import { z } from 'zod';

export const storyRoles = ['Observation', 'Opening', 'Question', 'Setup', 'Complication', 'Reveal', 'Payoff', 'Callback', 'Resolution'];
export const storyLinkKinds = ['Setup and payoff', 'Callback', 'Prerequisite'];
const short = z.string().trim().max(500).default('');
const id = z.uuid();

export const storyBeat = z.object({
  order: z.number().int().min(0).max(100000).nullish(),
  role: z.enum(storyRoles).default('Observation'),
  purpose: short, change: short, scriptId: id.nullish()
});
export const storyLink = z.object({
  fromId: id, toId: id, kind: z.enum(storyLinkKinds), active: z.boolean().default(true)
}).refine(link => link.fromId !== link.toId, 'Choose two different beats.');
export const runningJoke = z.object({
  occurrenceIds: z.array(id).max(30).default([]),
  escalation: short, finalPayoff: short, active: z.boolean().default(true)
}).refine(joke => new Set(joke.occurrenceIds).size === joke.occurrenceIds.length, 'Choose distinct occurrences.');
