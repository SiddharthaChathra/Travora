import { db, must } from '@/lib/server/db';
import { badRequest, forbidden, ok, parseJson, route } from '@/lib/server/http';
import { currentUser, requireUser } from '@/lib/server/auth';
import { rateLimit } from '@/lib/server/rate-limit';
import { notify, requireNotBlocked } from '@/lib/server/social';
import { assertOwnMedia, findBusiness, type ReviewRow } from '@/lib/server/business';
import { completedEnquiryId, toClientReviews } from '@/lib/server/reviews';
import { reviewSummary } from '@/lib/server/profiles';
import { feedQuerySchema, reviewSchema, usernameSchema } from '@/lib/validations';

type Ctx = { params: Promise<{ username: string }> };

async function business(ctx: Ctx) {
  const name = usernameSchema.safeParse((await ctx.params).username);
  if (!name.success) throw badRequest('Invalid username.');
  return findBusiness(name.data);
}

/** Visible reviews, newest first (cursor-paginated), the summary, and the viewer's own review. */
export const GET = route<Ctx>(async (req, ctx) => {
  const biz = await business(ctx);
  const viewerId = currentUser(req)?.userId ?? null;
  const query = feedQuerySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!query.success) throw badRequest('Invalid query.');

  let q = db().from('reviews').select('*').eq('business_id', biz.id).eq('status', 'visible').order('created_at', { ascending: false }).limit(query.data.limit);
  if (query.data.cursor) q = q.lt('created_at', query.data.cursor);
  const rows = must(await q) as ReviewRow[];
  const mineRow = viewerId
    ? (must(await db().from('reviews').select('*').eq('business_id', biz.id).eq('author_id', viewerId).maybeSingle()) as ReviewRow | null)
    : null;

  const [reviews, [mine]] = await Promise.all([toClientReviews(rows, viewerId), mineRow ? toClientReviews([mineRow], viewerId) : Promise.resolve([null])]);
  return ok({
    reviews,
    mine,
    summary: await reviewSummary(biz.id),
    nextCursor: rows.length === query.data.limit ? rows[rows.length - 1].created_at : null,
  });
});

/** Create or update the viewer's single review of this business. Travellers only. */
export const POST = route<Ctx>(async (req, ctx) => {
  const me = requireUser(req);
  const biz = await business(ctx);
  if (me.userId === biz.id) throw forbidden('You can’t review your own business.');
  const role = must(await db().from('users').select('role').eq('id', me.userId).maybeSingle()) as { role: string } | null;
  if (role?.role !== 'traveller') throw forbidden('Only traveller accounts can write reviews.');
  await requireNotBlocked(me.userId, biz.id);
  await rateLimit('review', me.userId);
  const input = await parseJson(req, reviewSchema);
  assertOwnMedia(input.photos);

  const enquiryId = await completedEnquiryId(biz.id, me.userId);
  const existing = must(await db().from('reviews').select('id').eq('business_id', biz.id).eq('author_id', me.userId).maybeSingle()) as { id: string } | null;
  const values = {
    rating: input.rating,
    text: input.text,
    photos: input.photos,
    visited_on: input.visitedOn ?? null,
    enquiry_id: enquiryId,
    is_verified_visit: enquiryId !== null,
    updated_at: new Date().toISOString(),
  };
  const row = must(
    existing
      ? await db().from('reviews').update(values).eq('id', existing.id).select('*').single()
      : await db().from('reviews').insert({ ...values, business_id: biz.id, author_id: me.userId }).select('*').single(),
  ) as ReviewRow;
  if (!existing) await notify(biz.id, me.userId, 'review');
  const [review] = await toClientReviews([row], me.userId);
  return ok({ review, created: !existing }, { status: existing ? 200 : 201 });
});
