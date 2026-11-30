import { z } from 'zod';

/**
 * Account preferences stored in user_settings.prefs. Every key has a default, so a missing or
 * partly-filled row is always valid; unknown keys are dropped.
 */
export const PLAN_LANGUAGES = {
  en: 'English',
  hi: 'Hindi (हिन्दी)',
  ta: 'Tamil (தமிழ்)',
  te: 'Telugu (తెలుగు)',
  bn: 'Bengali (বাংলা)',
  mr: 'Marathi (मराठी)',
  kn: 'Kannada (ಕನ್ನಡ)',
  ml: 'Malayalam (മലയാളം)',
  fr: 'French (Français)',
  es: 'Spanish (Español)',
  de: 'German (Deutsch)',
} as const;
export type PlanLanguage = keyof typeof PLAN_LANGUAGES;

const audience3 = z.enum(['everyone', 'following', 'off']);

export const prefsSchema = z.object({
  notify: z
    .object({
      follows: z.boolean().default(true),
      likes: z.boolean().default(true),
      comments: z.boolean().default(true),
      mentions: z.boolean().default(true),
      messages: z.boolean().default(true),
      business: z.boolean().default(true),
    })
    .default({ follows: true, likes: true, comments: true, mentions: true, messages: true, business: true }),
  /** Who can comment on my posts: everyone, my followers, people I follow, or nobody. */
  commentsFrom: z.enum(['everyone', 'followers', 'following', 'off']).default('everyone'),
  /** Who can start a conversation with me: everyone, or only people I follow. */
  messagesFrom: z.enum(['everyone', 'following']).default('everyone'),
  /** Who can reply or react to my stories (replies arrive as messages). */
  storyReplies: audience3.default('everyone'),
  /** Let people who can see my story send it to someone in a message. */
  allowStoryShares: z.boolean().default(true),
  /** Who can @mention me (and notify me about it). */
  mentionsFrom: audience3.default('everyone'),
  /** Hide like counts on other people's posts while I browse. */
  hideLikeCounts: z.boolean().default(false),
  /** Hide the like count on my own posts from everyone else. */
  hideMyLikeCounts: z.boolean().default(false),
  hiddenWords: z
    .object({
      /** Hold back comments with common abusive words. */
      builtIn: z.boolean().default(false),
      /** Hold back comments containing any of these words or phrases. */
      custom: z.array(z.string().trim().toLowerCase().min(1).max(40)).max(100).default([]),
    })
    .default({ builtIn: false, custom: [] }),
  accessibility: z
    .object({
      reduceMotion: z.boolean().default(false),
      textSize: z.enum(['default', 'large', 'larger']).default('default'),
      highContrast: z.boolean().default(false),
    })
    .default({ reduceMotion: false, textSize: 'default', highContrast: false }),
  /** The language the AI trip planner writes plans in. */
  planLanguage: z.enum(Object.keys(PLAN_LANGUAGES) as [PlanLanguage, ...PlanLanguage[]]).default('en'),
});

export type Prefs = z.infer<typeof prefsSchema>;
export const DEFAULT_PREFS: Prefs = prefsSchema.parse({});

/** Reads stored prefs; anything invalid falls back to its default instead of failing. */
export function readPrefs(raw: unknown): Prefs {
  const parsed = prefsSchema.safeParse(raw ?? {});
  if (parsed.success) return parsed.data;
  // Keep the valid top-level keys, default the rest.
  const out: Record<string, unknown> = {};
  if (raw && typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw)) {
      const field = (prefsSchema.shape as Record<string, z.ZodTypeAny>)[k];
      if (field && field.safeParse(v).success) out[k] = v;
    }
  }
  return prefsSchema.parse(out);
}

/** A partial update: any subset of top-level keys (nested objects are replaced whole). */
// Built from the fields without their defaults: a plain .partial() would still fill in every missing
// key with its default, so saving one setting would reset all the others.
export const prefsPatchSchema = z
  .object(
    Object.fromEntries(
      Object.entries(prefsSchema.shape).map(([k, field]) => [k, (field as z.ZodDefault<z.ZodTypeAny>).unwrap().optional()]),
    ) as { [K in keyof typeof prefsSchema.shape]: z.ZodOptional<ReturnType<(typeof prefsSchema.shape)[K]['unwrap']>> },
  )
  .strict();
export type PrefsPatch = z.infer<typeof prefsPatchSchema>;

/** Small built-in list for the "hide offensive comments" switch; matched as whole words. */
export const BUILT_IN_HIDDEN_WORDS = ['idiot', 'stupid', 'moron', 'loser', 'scam', 'fraud', 'bastard', 'bitch', 'fuck', 'fucking', 'shit', 'asshole', 'chutiya', 'madarchod', 'bhenchod', 'harami', 'kutta', 'saala'];

/** Does this text contain one of the words? Whole-word for single words, substring for phrases. */
export function containsHiddenWord(text: string, words: string[]): boolean {
  const t = text.toLowerCase();
  return words.some((w) => {
    const word = w.trim().toLowerCase();
    if (!word) return false;
    if (/\s/.test(word)) return t.includes(word);
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^\\p{L}\\p{N}_])${escaped}($|[^\\p{L}\\p{N}_])`, 'u').test(t);
  });
}

/** @usernames mentioned in a piece of text (lowercased, unique, at most 10). */
export function extractMentions(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/(?:^|[^a-z0-9._@])@([a-z0-9._]{3,30})/gi)) {
    out.add(m[1].toLowerCase().replace(/\.+$/, ''));
    if (out.size >= 10) break;
  }
  return [...out];
}
