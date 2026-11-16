import { z } from 'zod';
import { db, must } from '@/lib/server/db';
import { badRequest, notFound, ok, parseJson, route } from '@/lib/server/http';
import { requireUser } from '@/lib/server/auth';
import { findUserByUsername, notify } from '@/lib/server/social';
import { usernameSchema } from '@/lib/validations';

type Ctx = { params: Promise<{ username: string }> };

const decisionSchema = z.object({ accept: z.boolean() });

/** Accept or decline a pending follow request from @username. */
export const POST = route<Ctx>(async (req, ctx) => {
  const me = requireUser(req);
  const parsed = usernameSchema.safeParse((await ctx.params).username);
  if (!parsed.success) throw badRequest('Invalid username.');
  const { accept } = await parseJson(req, decisionSchema);

  const requester = await findUserByUsername(parsed.data);
  if (!requester) throw notFound('User not found.');

  const query = db().from('follows');
  const match = { follower_id: requester.id, following_id: me.userId, status: 'pending' };
  const changed = must(
    accept
      ? await query.update({ status: 'accepted' }).match(match).select('follower_id')
      : await query.delete().match(match).select('follower_id'),
  ) as unknown[];
  if (changed.length === 0) throw notFound('No pending request from this user.');

  if (accept) await notify(requester.id, me.userId, 'follow_accepted');
  return ok({ status: accept ? 'accepted' : 'declined' });
});
