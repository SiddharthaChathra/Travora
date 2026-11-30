import { audit, requireUser } from '@/lib/server/auth';
import { db, must } from '@/lib/server/db';
import { badRequest, notFound, ok, route } from '@/lib/server/http';
import { rateLimit } from '@/lib/server/rate-limit';
import { findUserByUsername } from '@/lib/server/social';

type Ctx = { params: Promise<{ username: string }> };

async function target(params: Ctx['params'], meId: string) {
  const { username } = await params;
  if (!/^[a-z0-9._]{3,30}$/i.test(username)) throw badRequest('Invalid username.');
  const user = await findUserByUsername(username);
  if (!user) throw notFound('Account not found.');
  if (user.id === meId) throw badRequest('You can’t block yourself.');
  return user;
}

/**
 * Blocks an account. Both sides stop seeing each other's profile, posts and stories, can't
 * message, follow, comment, review or enquire; any follow between them is removed.
 * The blocked person isn't notified.
 */
export const POST = route<Ctx>(async (req, { params }) => {
  const me = requireUser(req);
  await rateLimit('write', me.userId);
  const other = await target(params, me.userId);
  must(await db().from('blocks').upsert({ blocker_id: me.userId, blocked_id: other.id }, { onConflict: 'blocker_id,blocked_id', ignoreDuplicates: true }));
  must(await db().from('follows').delete().eq('follower_id', me.userId).eq('following_id', other.id));
  must(await db().from('follows').delete().eq('follower_id', other.id).eq('following_id', me.userId));
  await audit('privacy.block', { userId: me.userId, req, metadata: { blocked: other.id } });
  return ok({ blocked: true });
});

/** Unblocks an account (previous follows are not restored). */
export const DELETE = route<Ctx>(async (req, { params }) => {
  const me = requireUser(req);
  await rateLimit('write', me.userId);
  const other = await target(params, me.userId);
  must(await db().from('blocks').delete().eq('blocker_id', me.userId).eq('blocked_id', other.id));
  await audit('privacy.unblock', { userId: me.userId, req, metadata: { unblocked: other.id } });
  return ok({ blocked: false });
});
