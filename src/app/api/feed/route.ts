import { db, must } from '@/lib/server/db';
import { badRequest, ok, route } from '@/lib/server/http';
import { currentUser } from '@/lib/server/auth';
import { toClientPosts, type DbPost } from '@/lib/server/social';
import { interleave, pickPromotions, promoSlotsFor } from '@/lib/server/promotions';
import { feedQuerySchema } from '@/lib/validations';

/**
 * Newest-first feed of posts the viewer is allowed to see. `kind=reel` returns reels.
 * Photo feeds also carry a few clearly labelled promoted posts from verified businesses.
 */
export const GET = route(async (req) => {
  const params = Object.fromEntries(req.nextUrl.searchParams);
  const parsed = feedQuerySchema.safeParse(params);
  if (!parsed.success) throw badRequest('Invalid feed query.', parsed.error.flatten().fieldErrors);
  const kind = params.kind === 'reel' || params.kind === 'vlog' ? params.kind : 'post';

  const viewerId = currentUser(req)?.userId ?? null;
  const posts = must(
    await db().rpc('feed_posts', {
      p_viewer: viewerId,
      p_kind: kind,
      p_before: parsed.data.cursor ?? null,
      p_limit: parsed.data.limit,
    }),
  ) as DbPost[];

  const promoted = kind === 'post' ? await pickPromotions(req, viewerId, promoSlotsFor(posts.length), new Set(posts.map((p) => p.id))) : [];
  const meta = new Map(promoted.map((p) => [p.id, p.promoted_meta]));
  // Promoted posts already on this page get labelled in place; the rest are inserted at promo slots.
  const mixed = interleave<DbPost>(posts, promoted.filter((p) => !p.promoted_meta.inPage));

  const feed = (await toClientPosts(mixed, viewerId)).map((p) => (meta.has(p.id) ? { ...p, promoted: { cta: meta.get(p.id)!.cta, offerId: meta.get(p.id)!.offerId } } : { ...p, promoted: null }));
  // The cursor follows organic posts only, so promotions never shift pagination.
  const nextCursor = posts.length === parsed.data.limit ? posts[posts.length - 1].created_at : null;
  return ok({ feed, nextCursor });
});
