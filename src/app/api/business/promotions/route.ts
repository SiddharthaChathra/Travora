import { db, must } from '@/lib/server/db';
import { badRequest, notFound, ok, parseJson, route } from '@/lib/server/http';
import { audit } from '@/lib/server/auth';
import { rateLimit } from '@/lib/server/rate-limit';
import { requireBusiness } from '@/lib/server/business';
import { promoteSchema } from '@/lib/validations';

/** Fair use on the free tier: a few promotions at a time, each for up to 14 days. */
const MAX_ACTIVE_PROMOTIONS = 3;

/** The owner's posts with their promotion state, newest first. */
export const GET = route(async (req) => {
  const me = await requireBusiness(req);
  const rows = must(
    await db().from('posts').select('id, kind, caption, media, created_at, promoted_until, cta, offer_id').eq('author_id', me.userId).order('created_at', { ascending: false }).limit(60),
  ) as { id: string; kind: string; caption: string; media: { url: string; type: string }[]; created_at: string; promoted_until: string | null; cta: string | null; offer_id: string | null }[];
  return ok({
    maxActive: MAX_ACTIVE_PROMOTIONS,
    posts: rows.map((p) => ({
      id: p.id,
      kind: p.kind,
      caption: p.caption,
      thumbnail: p.media[0] ?? null,
      createdAt: p.created_at,
      promotedUntil: p.promoted_until && new Date(p.promoted_until) > new Date() ? p.promoted_until : null,
      cta: p.cta,
      offerId: p.offer_id,
    })),
  });
});

/** Promote one of the owner's posts. Only verified businesses can promote. */
export const POST = route(async (req) => {
  const me = await requireBusiness(req);
  if (me.verificationStatus !== 'verified') throw badRequest('Promotions are available once your business is verified.');
  await rateLimit('write', me.userId);
  const input = await parseJson(req, promoteSchema);

  const post = must(await db().from('posts').select('id, promoted_until').eq('id', input.postId).eq('author_id', me.userId).maybeSingle()) as
    | { id: string; promoted_until: string | null }
    | null;
  if (!post) throw notFound('Post not found.');
  const now = new Date();
  const alreadyActive = post.promoted_until !== null && new Date(post.promoted_until) > now;
  if (!alreadyActive) {
    const { count } = await db().from('posts').select('id', { count: 'exact', head: true }).eq('author_id', me.userId).gt('promoted_until', now.toISOString());
    if ((count ?? 0) >= MAX_ACTIVE_PROMOTIONS) throw badRequest(`You can promote up to ${MAX_ACTIVE_PROMOTIONS} posts at a time. Stop one first.`);
  }
  if (input.offerId) {
    const o = must(await db().from('business_offers').select('id').eq('id', input.offerId).eq('business_id', me.userId).maybeSingle());
    if (!o) throw badRequest('That offer isn’t one of yours.');
  }
  const until = new Date(now.getTime() + input.days * 86_400_000).toISOString();
  must(await db().from('posts').update({ promoted_until: until, cta: input.cta ?? null, offer_id: input.offerId ?? null }).eq('id', post.id));
  await audit('business.promotion_started', { userId: me.userId, req, metadata: { postId: post.id, days: input.days } });
  return ok({ promotedUntil: until });
});
