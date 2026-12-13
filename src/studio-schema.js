import { z } from 'zod';

export const uploadLimit = 24 * 1024 * 1024;
export const backupLimit = 128 * 1024 * 1024;
export const sourceTextLimit = 500_000;
export const evidenceRelations = ['supports', 'contradicts', 'qualifies', 'provides context'];
export const mediaTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif',
  'video/mp4', 'video/webm', 'audio/mpeg', 'audio/wav', 'audio/ogg', 'text/vtt', 'application/x-subrip'];
export const mediaSchema = z.object({
  hash: z.string().regex(/^[a-f0-9]{64}$/),
  name: z.string().min(1).max(240),
  mime: z.enum(mediaTypes),
  size: z.number().int().min(1).max(uploadLimit)
});

const short = z.string().trim().max(500).default('');
const seconds = z.number().min(0).max(24 * 60 * 60);
export const productionSchema = z.object({
  sceneId: z.uuid().nullish(), assetId: z.uuid().nullish(),
  order: z.number().int().min(0).max(100000).nullish(),
  start: seconds.nullish(), duration: seconds.nullish(),
  setup: short, framing: short, location: short, lighting: short, props: short, sound: short,
  priority: z.enum(['Optional', 'Normal', 'Essential']).default('Normal'),
  progress: z.enum(['Planned', 'Ready', 'Captured', 'In cut']).default('Planned')
});
export const assetDetailsSchema = z.object({
  tags: short, credit: short, permission: z.enum(['Unknown', 'Creator-owned', 'Licensed', 'Permission on file']).default('Unknown'),
  license: short, localReference: z.string().trim().max(4000).default('')
});
export const publicationSchema = z.object({
  platform: z.string().trim().min(1).max(80),
  publishedAt: z.iso.date().nullish(),
  duration: seconds.nullish(),
  productionHours: z.number().min(0).max(100000).nullish(),
  satisfaction: z.number().int().min(1).max(5).nullish(),
  thumbnailId: z.uuid().nullish(), techniques: short
});

export const analyticsMetrics = {
  views: 'Views', impressions: 'Impressions', ctr: 'Impressions click-through rate (%)',
  avgViewDuration: 'Average view duration (seconds)', avgPercentViewed: 'Average percentage viewed (%)',
  watchHours: 'Watch time (hours)', returningViewers: 'Returning viewers', subscribers: 'Subscribers gained',
  likes: 'Likes', comments: 'Comments', shares: 'Shares'
};
const count = z.number().int().min(0);
const metricSchema = z.object({
  views: count.optional(), impressions: count.optional(), ctr: z.number().min(0).max(100).optional(),
  avgViewDuration: seconds.optional(), avgPercentViewed: z.number().min(0).optional(),
  watchHours: z.number().min(0).optional(), returningViewers: count.optional(),
  subscribers: z.number().int().optional(), likes: count.optional(), comments: count.optional(), shares: count.optional()
}).refine(values => Object.keys(values).length, 'Supply at least one metric.');
export const analyticsSchema = z.object({
  publicationId: z.uuid(), start: z.iso.date(), end: z.iso.date(), collectedAt: z.iso.date(),
  segment: z.string().trim().max(120).default(''), metrics: metricSchema,
  origin: z.enum(['manual', 'csv', 'youtube']).optional()
}).refine(data => data.start <= data.end && data.end <= data.collectedAt,
  'Reporting start must precede reporting end and collection date.');

const paperUrl = z.url({ protocol: /^https?$/ });
export const sourceTextSchema = z.object({
  text: z.string().trim().min(1).max(sourceTextLimit),
  provenance: z.enum(['creator-provided', 'arxiv-html']),
  url: paperUrl.optional(), retrievedAt: z.iso.datetime()
});
export const evidenceSchema = z.object({
  sourceId: z.uuid(), sourceVersion: z.number().int().positive(),
  relation: z.enum(evidenceRelations), quote: z.string().trim().min(5).max(2000), locator: short
});
