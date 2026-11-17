import { z } from 'zod';
import { db, must } from '@/lib/server/db';
import { badRequest, notFound, ok, parseJson, route } from '@/lib/server/http';
import { requireBusiness } from '@/lib/server/business';
import { loadAnalytics } from '@/lib/server/analytics-data';
import { SAFETY_RULES, generateJson, userContent } from '@/lib/server/ai';
import {
  INSIGHTS_SYSTEM, insightsJsonSchema, insightsResult, offerCopyJsonSchema, offerCopyResult,
  reviewReplyJsonSchema, reviewReplyPrompt, reviewReplyResult,
} from '@/lib/ai-prompts';

const body = z.discriminatedUnion('task', [
  z.object({ task: z.literal('offer_copy'), idea: z.string().trim().min(5, 'Describe the offer in a few words.').max(500) }),
  z.object({ task: z.literal('review_reply'), reviewId: z.string().uuid() }),
  z.object({ task: z.literal('insights'), days: z.union([z.literal(7), z.literal(30), z.literal(90)]).default(30) }),
]);

const TYPE_NAME: Record<string, string> = { agency: 'travel agency', hotel: 'hotel / homestay', restaurant: 'restaurant / café' };

/** AI helpers for business accounts: offer copy, review-reply drafts, analytics insights. */
export const POST = route(async (req) => {
  const me = await requireBusiness(req);
  const input = await parseJson(req, body);
  const bp = must(await db().from('business_profiles').select('business_name, business_type').eq('user_id', me.userId).single()) as {
    business_name: string;
    business_type: string;
  };
  const typeName = TYPE_NAME[bp.business_type] ?? bp.business_type;

  if (input.task === 'offer_copy') {
    const result = await generateJson({
      userId: me.userId,
      system: `You write short, honest offer copy for "${bp.business_name}", a ${typeName} on Travora (a travel app in India). Clear title, optional discount label, and 1–3 sentences of details and terms. Only use facts from the idea; don't invent dates, prices or conditions.\n${SAFETY_RULES}`,
      input: `Write 3 versions of an offer from this idea:\n${userContent(input.idea)}`,
      jsonSchema: offerCopyJsonSchema,
      schema: offerCopyResult,
      maxOutputTokens: 700,
    });
    return ok(result);
  }

  if (input.task === 'review_reply') {
    const review = must(await db().from('reviews').select('rating, text, business_id').eq('id', input.reviewId).maybeSingle()) as
      | { rating: number; text: string; business_id: string }
      | null;
    if (!review || review.business_id !== me.userId) throw notFound('Review not found.');
    const p = reviewReplyPrompt({ businessName: bp.business_name, businessType: typeName, rating: review.rating });
    const result = await generateJson({
      userId: me.userId,
      system: `${p.system}\n${SAFETY_RULES}`,
      input: `${p.text}\n${userContent(review.text)}`,
      jsonSchema: reviewReplyJsonSchema,
      schema: reviewReplyResult,
      maxOutputTokens: 700,
    });
    return ok(result);
  }

  // Insights: only aggregate numbers go to the model (no names, no individual data).
  const { analytics: a } = await loadAnalytics(me.userId, input.days);
  if (a.totals.profileViews + a.totals.enquiries + a.totals.ctaClicks === 0) {
    throw badRequest('Not enough activity yet for insights. Share your profile link and check back in a few days.');
  }
  const facts = {
    periodDays: a.days,
    totals: a.totals,
    clicksByButton: a.ctaByKind,
    enquiriesByStatus: a.enquiriesByStatus,
    reviewsPerMonth: a.reviewTrend,
    recentPosts: a.posts.map((p) => ({ likes: p.likes, comments: p.comments, saves: p.saves, promoted: p.promoted, engagementRatePercent: p.engagementRate })),
    audience: {
      visitorAgeBands: a.audience.viewers.ageBands.items,
      visitorGenders: a.audience.viewers.genders.items,
      visitorCountries: a.audience.viewers.countries.items,
    },
  };
  const day = new Date().toISOString().slice(0, 10);
  const result = await generateJson({
    userId: me.userId,
    system: `${INSIGHTS_SYSTEM}\nThe business is a ${typeName}.\n${SAFETY_RULES}`,
    input: `Analytics for the last ${a.days} days (JSON):\n${JSON.stringify(facts)}`,
    jsonSchema: insightsJsonSchema,
    schema: insightsResult,
    maxOutputTokens: 900,
    // Same numbers, same day → same answer; saves quota.
    cacheKey: `insights:${me.userId}:${a.days}:${day}`,
    cacheSeconds: 6 * 60 * 60,
  });
  return ok(result);
});
