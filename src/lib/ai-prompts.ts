/**
 * Prompts and answer schemas for Travora's AI features (pure, unit-tested).
 * Each feature has: a JSON Schema sent to Gemini, the same shape in Zod (checked on our side),
 * and a prompt builder. Prompts never include names, usernames, emails or phone numbers.
 */
import { z } from 'zod';

const str = (max: number) => z.string().trim().min(1).max(max);

// ---------------------------------------------------------------- captions (everyone)
export const captionResult = z.object({
  options: z
    .array(z.object({ caption: str(400), hashtags: z.array(z.string().trim().regex(/^[\p{L}\p{N}_]{1,40}$/u)).max(8) }))
    .min(1)
    .max(3),
});
export type CaptionResult = z.infer<typeof captionResult>;
export const captionJsonSchema = {
  type: 'object',
  properties: {
    options: {
      type: 'array',
      description: 'Three different caption options.',
      items: {
        type: 'object',
        properties: {
          caption: { type: 'string', description: 'The caption text, under 300 characters, no hashtags inside it.' },
          hashtags: { type: 'array', items: { type: 'string', description: 'A hashtag without the # sign, letters/numbers/underscore only.' } },
        },
        required: ['caption', 'hashtags'],
      },
    },
  },
  required: ['options'],
};

export function captionPrompt(p: { audience: 'traveller' | 'business'; tone: 'friendly' | 'fun' | 'professional'; notes?: string; location?: string; hasImage: boolean; businessType?: string }) {
  return {
    system:
      p.audience === 'business'
        ? `You write social media captions for a ${p.businessType ?? 'travel'} business on Travora, a travel community app in India. Captions invite travellers to visit or enquire, without pressure or exaggeration.`
        : 'You help travellers write captions for their travel photos on Travora, a travel community app. Captions sound like a real person sharing a moment, not an advert.',
    text: [
      `Write 3 different captions in a ${p.tone} tone. Each under 300 characters, with 3–6 relevant hashtags (no # in the list).`,
      p.hasImage ? 'Base the captions on what is actually visible in the photo.' : 'There is no photo; use the notes.',
      p.location ? `Location: ${p.location}` : '',
      p.notes ? `Notes from the user:` : '',
    ]
      .filter(Boolean)
      .join('\n'),
  };
}

// ---------------------------------------------------------------- offer copy (business)
export const offerCopyResult = z.object({
  options: z
    .array(z.object({ title: str(100), discountLabel: z.string().trim().max(40).nullable(), description: z.string().trim().max(600) }))
    .min(1)
    .max(3),
});
export type OfferCopyResult = z.infer<typeof offerCopyResult>;
export const offerCopyJsonSchema = {
  type: 'object',
  properties: {
    options: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Short offer title, under 80 characters.' },
          discountLabel: { type: ['string', 'null'], description: 'e.g. "20% off" — only if the idea states a discount, else null.' },
          description: { type: 'string', description: 'Details and terms in 1–3 short sentences, only using facts from the idea.' },
        },
        required: ['title', 'discountLabel', 'description'],
      },
    },
  },
  required: ['options'],
};

// ---------------------------------------------------------------- review replies (business)
export const reviewReplyResult = z.object({ replies: z.array(str(1000)).min(1).max(3) });
export const reviewReplyJsonSchema = {
  type: 'object',
  properties: { replies: { type: 'array', description: 'Two different reply drafts.', items: { type: 'string' } } },
  required: ['replies'],
};
export function reviewReplyPrompt(p: { businessName: string; businessType: string; rating: number }) {
  return {
    system: `You draft public replies from "${p.businessName}" (a ${p.businessType} on Travora) to traveller reviews. Replies are warm, specific to what the review says, under 80 words, and signed as the team. For criticism: thank them, acknowledge the issue honestly, say what will be done only in general terms (never promise refunds or compensation), and invite them back. Never argue, never reveal private details, never use the reviewer's name.`,
    text: `Write 2 different reply drafts to this ${p.rating}-star review:`,
  };
}

// ---------------------------------------------------------------- insights (business)
export const insightsResult = z.object({
  headline: str(160),
  insights: z.array(z.object({ title: str(80), detail: str(300) })).min(1).max(4),
  actions: z.array(str(200)).min(1).max(4),
});
export type InsightsResult = z.infer<typeof insightsResult>;
export const insightsJsonSchema = {
  type: 'object',
  properties: {
    headline: { type: 'string', description: 'One sentence summing up the period.' },
    insights: { type: 'array', items: { type: 'object', properties: { title: { type: 'string' }, detail: { type: 'string' } }, required: ['title', 'detail'] } },
    actions: { type: 'array', description: 'Concrete next steps inside Travora (reply faster, add photos, create an offer...).', items: { type: 'string' } },
  },
  required: ['headline', 'insights', 'actions'],
};
export const INSIGHTS_SYSTEM =
  'You are a friendly analyst for small travel businesses (agencies, homestays, hotels, restaurants) in India using Travora. Explain the numbers in plain language, compare with the previous period when given, and suggest practical next steps that can be done in Travora (complete profile, add photos or prices, reply to enquiries and reviews faster, create an offer, promote a post). Only use the numbers provided; if data is thin, say so and suggest how to get more. Keep each detail under 40 words.';

// ---------------------------------------------------------------- review highlights (public)
export const highlightsResult = z.object({
  summary: str(300),
  loved: z.array(str(120)).max(4),
  improve: z.array(str(120)).max(3),
});
export type HighlightsResult = z.infer<typeof highlightsResult>;
export const highlightsJsonSchema = {
  type: 'object',
  properties: {
    summary: { type: 'string', description: 'Two sentences: what travellers say overall.' },
    loved: { type: 'array', description: 'Up to 4 things several reviews praise.', items: { type: 'string' } },
    improve: { type: 'array', description: 'Up to 3 things several reviews criticise; empty if none.', items: { type: 'string' } },
  },
  required: ['summary', 'loved', 'improve'],
};
export const HIGHLIGHTS_SYSTEM =
  'You summarise traveller reviews of a business for other travellers deciding whether to go. Be balanced and factual: only mention points that appear in the reviews, prefer points raised by more than one review, and never quote or name individual reviewers. Short phrases for lists (under 12 words each).';

/** Minimum reviews before highlights are shown (too few would just repeat one person). */
export const HIGHLIGHTS_MIN_REVIEWS = 3;
