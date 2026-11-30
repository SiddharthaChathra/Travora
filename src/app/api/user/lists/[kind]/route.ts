import { z } from 'zod';
import { requireUser } from '@/lib/server/auth';
import { db, must } from '@/lib/server/db';
import { badRequest, notFound, ok, parseJson, route } from '@/lib/server/http';
import { rateLimit } from '@/lib/server/rate-limit';
import { findUserByUsername, requireNotBlocked } from '@/lib/server/social';
import { LIST_KINDS, type ListKind } from '@/lib/server/settings';
import { usernameSchema } from '@/lib/validations';

type Ctx = { params: Promise<{ kind: string }> };

/** URL slug (mute-posts) → list kind (mute_posts). */
async function kindParam(ctx: Ctx): Promise<ListKind> {
  const kind = (await ctx.params).kind.replace(/-/g, '_') as ListKind;
  if (!LIST_KINDS.includes(kind)) throw badRequest('Unknown list.');
  return kind;
}

const bodySchema = z.object({ username: usernameSchema });

/** People on one of your lists (only you can see it), newest first. */
export const GET = route<Ctx>(async (req, ctx) => {
  const me = requireUser(req);
  const kind = await kindParam(ctx);
  const rows = must(
    await db()
      .from('user_lists')
      .select('created_at, users!user_lists_target_id_fkey(username, full_name, avatar_url)')
      .eq('owner_id', me.userId)
      .eq('kind', kind)
      .order('created_at', { ascending: false })
      .limit(500),
  ) as unknown as { created_at: string; users: { username: string; full_name: string; avatar_url: string | null } | null }[];
  return ok({
    people: rows
      .filter((r) => r.users)
      .map((r) => ({ username: r.users!.username, name: r.users!.full_name, avatar: r.users!.avatar_url, addedAt: r.created_at })),
  });
});

/** Add someone. Close friends must follow you; nobody is told they were added. */
export const POST = route<Ctx>(async (req, ctx) => {
  const me = requireUser(req);
  const kind = await kindParam(ctx);
  await rateLimit('write', me.userId);
  const { username } = await parseJson(req, bodySchema);
  const target = await findUserByUsername(username);
  if (!target) throw notFound('No account with that username.');
  if (target.id === me.userId) throw badRequest('You can’t add yourself.');
  await requireNotBlocked(me.userId, target.id);
  if (kind === 'close_friend') {
    const follows = must(
      await db().from('follows').select('status').eq('follower_id', target.id).eq('following_id', me.userId).eq('status', 'accepted').maybeSingle(),
    );
    if (!follows) throw badRequest(`@${target.username} doesn’t follow you. Close friends are chosen from your followers.`);
  }
  const { error } = await db().from('user_lists').insert({ owner_id: me.userId, kind, target_id: target.id });
  if (error && error.code !== '23505') throw error; // already on the list → fine
  return ok({ added: target.username }, { status: 201 });
});

/** Remove someone: DELETE ?username=… */
export const DELETE = route<Ctx>(async (req, ctx) => {
  const me = requireUser(req);
  const kind = await kindParam(ctx);
  const parsed = usernameSchema.safeParse(req.nextUrl.searchParams.get('username') ?? '');
  if (!parsed.success) throw badRequest('Pass ?username=…');
  const target = await findUserByUsername(parsed.data);
  if (!target) throw notFound('No account with that username.');
  must(await db().from('user_lists').delete().eq('owner_id', me.userId).eq('kind', kind).eq('target_id', target.id));
  return ok({ removed: target.username });
});
