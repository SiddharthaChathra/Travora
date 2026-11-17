import { db, must } from '@/lib/server/db';
import { badRequest, clientIp, ok, route } from '@/lib/server/http';
import { currentUser } from '@/lib/server/auth';
import { findBusiness } from '@/lib/server/business';
import { SAFETY_RULES, aiEnabled, generateJson, userContent } from '@/lib/server/ai';
import { HIGHLIGHTS_MIN_REVIEWS, HIGHLIGHTS_SYSTEM, highlightsJsonSchema, highlightsResult } from '@/lib/ai-prompts';
import { usernameSchema } from '@/lib/validations';

type Ctx = { params: Promise<{ username: string }> };

/**
 * "What travellers say": an AI summary of a business's visible reviews. Cached until the reviews
 * change, so most visitors are served from the cache and the free AI quota lasts.
 */
export const GET = route<Ctx>(async (req, ctx) => {
  const name = usernameSchema.safeParse((await ctx.params).username);
  if (!name.success) throw badRequest('Invalid username.');
  if (!aiEnabled()) return ok({ highlights: null, reason: 'disabled' });
  const biz = await findBusiness(name.data);

  const rows = must(
    await db().from('reviews').select('rating, text, updated_at').eq('business_id', biz.id).eq('status', 'visible').order('updated_at', { ascending: false }).limit(60),
  ) as { rating: number; text: string; updated_at: string }[];
  if (rows.length < HIGHLIGHTS_MIN_REVIEWS) return ok({ highlights: null, reason: 'too_few_reviews', count: rows.length });

  const fingerprint = `${rows.length}:${rows[0].updated_at}`;
  const text = rows.map((r, i) => `Review ${i + 1} (${r.rating}/5): ${r.text}`).join('\n\n');
  const highlights = await generateJson({
    userId: currentUser(req)?.userId ?? `ip:${clientIp(req)}`,
    system: `${HIGHLIGHTS_SYSTEM}\n${SAFETY_RULES}`,
    input: `Summarise these ${rows.length} reviews:\n${userContent(text)}`,
    jsonSchema: highlightsJsonSchema,
    schema: highlightsResult,
    maxOutputTokens: 600,
    cacheKey: `highlights:${biz.id}:${fingerprint}`,
    cacheSeconds: 30 * 86_400,
  });
  return ok({ highlights, basedOn: rows.length });
});
