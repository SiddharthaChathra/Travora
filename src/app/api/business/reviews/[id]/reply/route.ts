import { db, must } from '@/lib/server/db';
import { notFound, ok, parseJson, route, uuidParam } from '@/lib/server/http';
import { rateLimit } from '@/lib/server/rate-limit';
import { notify } from '@/lib/server/social';
import { requireBusiness, type ReviewRow } from '@/lib/server/business';
import { toClientReviews } from '@/lib/server/reviews';
import { reviewReplySchema } from '@/lib/validations';

type Ctx = { params: Promise<{ id: string }> };

/** The business's public reply to a review of it (one reply; editing replaces it). */
export const PUT = route<Ctx>(async (req, ctx) => {
  const me = await requireBusiness(req);
  await rateLimit('write', me.userId);
  const id = await uuidParam(ctx.params, 'review');
  const { reply } = await parseJson(req, reviewReplySchema);
  const before = must(await db().from('reviews').select('reply, author_id').eq('id', id).eq('business_id', me.userId).maybeSingle()) as
    | { reply: string | null; author_id: string }
    | null;
  if (!before) throw notFound('Review not found.');
  const row = must(
    await db().from('reviews').update({ reply, replied_at: new Date().toISOString() }).eq('id', id).eq('business_id', me.userId).select('*').single(),
  ) as ReviewRow;
  if (!before.reply) await notify(before.author_id, me.userId, 'review_reply');
  const [review] = await toClientReviews([row], me.userId);
  return ok({ review });
});

export const DELETE = route<Ctx>(async (req, ctx) => {
  const me = await requireBusiness(req);
  const id = await uuidParam(ctx.params, 'review');
  const rows = must(await db().from('reviews').update({ reply: null, replied_at: null }).eq('id', id).eq('business_id', me.userId).select('id')) as { id: string }[];
  if (!rows.length) throw notFound('Review not found.');
  return ok({});
});
