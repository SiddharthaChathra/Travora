import { db, must } from '@/lib/server/db';
import { ok, route } from '@/lib/server/http';
import { requireBusiness, type ReviewRow } from '@/lib/server/business';
import { toClientReviews } from '@/lib/server/reviews';
import { reviewSummary } from '@/lib/server/profiles';

/** All reviews of the owner's business (including hidden ones, so they can see what moderation removed). */
export const GET = route(async (req) => {
  const me = await requireBusiness(req);
  const rows = must(await db().from('reviews').select('*').eq('business_id', me.userId).order('created_at', { ascending: false }).limit(200)) as ReviewRow[];
  return ok({ reviews: await toClientReviews(rows, me.userId), summary: await reviewSummary(me.userId) });
});
