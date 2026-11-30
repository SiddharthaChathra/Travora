import 'server-only';
import type { NextRequest } from 'next/server';
import { db, must } from './db';
import { firstInWindow } from './rate-limit';
import { recordEvent, viewerKey } from './business';
import type { DbPost } from './social';

/** How often a promoted post may be shown to the same person. */
const FREQUENCY_CAP_SECONDS = 6 * 60 * 60;
/** First promoted slot after this many organic posts, then every PROMO_EVERY. */
export const PROMO_FIRST_SLOT = 3;
export const PROMO_EVERY = 8;

export interface PromotedMeta {
  cta: string | null;
  offerId: string | null;
  /** Already in this page of the normal feed: label it in place instead of inserting a copy. */
  inPage: boolean;
}

/**
 * Picks promoted posts for this feed page: from verified businesses the viewer doesn't follow
 * (followers already see them), never the viewer's own, never across a block, at most once per
 * 6 hours per viewer per post. Each pick is recorded as an impression for the business.
 */
export async function pickPromotions(req: NextRequest, viewerId: string | null, slots: number, pageIds: Set<string>) {
  if (slots <= 0) return [] as (DbPost & { promoted_meta: PromotedMeta })[];
  const now = new Date().toISOString();
  const candidates = must(
    await db().from('posts').select('*').gt('promoted_until', now).order('promoted_until', { ascending: false }).limit(30),
  ) as (DbPost & { cta: string | null; offer_id: string | null })[];
  if (!candidates.length) return [];

  const authorIds = [...new Set(candidates.map((c) => c.author_id))];
  const none = Promise.resolve({ data: [], error: null });
  const [verified, following, blocking, blockedBy] = await Promise.all([
    db().from('business_profiles').select('user_id').in('user_id', authorIds).eq('verification_status', 'verified'),
    viewerId ? db().from('follows').select('following_id').eq('follower_id', viewerId).in('following_id', authorIds) : none,
    viewerId ? db().from('blocks').select('blocked_id').eq('blocker_id', viewerId).in('blocked_id', authorIds) : none,
    viewerId ? db().from('blocks').select('blocker_id').eq('blocked_id', viewerId).in('blocker_id', authorIds) : none,
  ]);
  const verifiedIds = new Set((must(verified) as { user_id: string }[]).map((r) => r.user_id));
  const followed = new Set((must(following) as { following_id: string }[]).map((r) => r.following_id));
  const blocked = new Set([
    ...(must(blocking) as { blocked_id: string }[]).map((b) => b.blocked_id),
    ...(must(blockedBy) as { blocker_id: string }[]).map((b) => b.blocker_id),
  ]);

  const eligible = candidates.filter(
    (c) => verifiedIds.has(c.author_id) && c.author_id !== viewerId && !followed.has(c.author_id) && !blocked.has(c.author_id),
  );
  // Shuffle so several promotions share the slots fairly.
  for (let i = eligible.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [eligible[i], eligible[j]] = [eligible[j], eligible[i]];
  }

  const picked: (DbPost & { promoted_meta: PromotedMeta })[] = [];
  const usedAuthors = new Set<string>();
  for (const c of eligible) {
    if (picked.length >= slots) break;
    if (usedAuthors.has(c.author_id)) continue;
    const key = viewerKey(req, c.author_id, viewerId);
    if (!(await firstInWindow(`promo:${key}:${c.id}`, FREQUENCY_CAP_SECONDS))) continue;
    usedAuthors.add(c.author_id);
    picked.push({ ...c, promoted_meta: { cta: c.cta, offerId: c.offer_id, inPage: pageIds.has(c.id) } });
    await recordEvent(c.author_id, 'promo_impression', { postId: c.id, viewerKey: key });
  }
  return picked;
}

/** Inserts promoted posts into a page of organic posts at the promo slots. */
export function interleave<T>(organic: T[], promoted: T[]): T[] {
  const out: T[] = [];
  let p = 0;
  organic.forEach((post, i) => {
    out.push(post);
    const position = i + 1;
    if (p < promoted.length && position >= PROMO_FIRST_SLOT && (position - PROMO_FIRST_SLOT) % PROMO_EVERY === 0) out.push(promoted[p++]);
  });
  // Short pages still get one promotion at the end.
  if (p === 0 && promoted.length && organic.length > 0) out.push(promoted[0]);
  return out;
}

export const promoSlotsFor = (organicCount: number) =>
  organicCount === 0 ? 0 : 1 + Math.max(0, Math.floor((organicCount - PROMO_FIRST_SLOT) / PROMO_EVERY));
