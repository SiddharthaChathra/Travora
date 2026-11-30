import type { NextRequest } from 'next/server';
import { db, must } from '@/lib/server/db';
import { badRequest, notFound, ok, route } from '@/lib/server/http';
import { requireUser } from '@/lib/server/auth';
import { rateLimit } from '@/lib/server/rate-limit';
import { initialFollowStatus } from '@/lib/server/privacy';
import { findUserByUsername, notify, requireNotBlocked } from '@/lib/server/social';
import { usernameSchema } from '@/lib/validations';

type Ctx = { params: Promise<{ username: string }> };

async function target(req: NextRequest, ctx: Ctx) {
  const viewer = requireUser(req);
  const parsed = usernameSchema.safeParse((await ctx.params).username);
  if (!parsed.success) throw badRequest('Invalid username.');
  const user = await findUserByUsername(parsed.data);
  if (!user) throw notFound('User not found.');
  if (user.id === viewer.userId) throw badRequest('You can’t follow yourself.');
  await rateLimit('write', viewer.userId);
  return { viewer, user };
}

/** Follow. Private accounts get a pending request; public accounts are followed immediately. */
export const POST = route<Ctx>(async (req, ctx) => {
  const { viewer, user } = await target(req, ctx);
  await requireNotBlocked(viewer.userId, user.id);

  const existing = must(
    await db().from('follows').select('status').eq('follower_id', viewer.userId).eq('following_id', user.id).maybeSingle(),
  ) as { status: 'pending' | 'accepted' } | null;
  if (existing) return ok({ status: existing.status });

  const status = initialFollowStatus({ isPrivate: user.is_private });
  must(await db().from('follows').insert({ follower_id: viewer.userId, following_id: user.id, status }));
  await notify(user.id, viewer.userId, status === 'pending' ? 'follow_request' : 'follow');
  return ok({ status }, { status: 201 });
});

/** Unfollow, or cancel a pending request. */
export const DELETE = route<Ctx>(async (req, ctx) => {
  const { viewer, user } = await target(req, ctx);
  must(await db().from('follows').delete().eq('follower_id', viewer.userId).eq('following_id', user.id));
  return ok({ status: 'none' });
});
