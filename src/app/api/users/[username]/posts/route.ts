import { db, must } from '@/lib/server/db';
import { badRequest, ok, route } from '@/lib/server/http';
import { currentUser } from '@/lib/server/auth';
import { loadProfileOwner } from '@/lib/server/profiles';
import { toClientPosts, type DbPost } from '@/lib/server/social';
import { feedQuerySchema, usernameSchema } from '@/lib/validations';

type Ctx = { params: Promise<{ username: string }> };

/** One account's posts, newest first. Private accounts return `locked` unless the viewer is an accepted follower. */
export const GET = route<Ctx>(async (req, ctx) => {
  const name = usernameSchema.safeParse(decodeURIComponent((await ctx.params).username).replace(/^@/, ''));
  if (!name.success) throw badRequest('Invalid username.');
  const params = Object.fromEntries(req.nextUrl.searchParams);
  const query = feedQuerySchema.safeParse(params);
  if (!query.success) throw badRequest('Invalid query.', query.error.flatten().fieldErrors);
  const kind = params.kind === 'reel' || params.kind === 'vlog' ? params.kind : 'post';

  const viewerId = currentUser(req)?.userId ?? null;
  const { user, canView } = await loadProfileOwner(name.data, viewerId);
  if (!canView) return ok({ posts: [], nextCursor: null, locked: true });

  let q = db().from('posts').select('*').eq('author_id', user.id).eq('kind', kind).order('created_at', { ascending: false }).limit(query.data.limit);
  if (query.data.cursor) q = q.lt('created_at', query.data.cursor);
  const rows = must(await q) as DbPost[];
  const posts = await toClientPosts(rows, viewerId);
  const nextCursor = rows.length === query.data.limit ? rows[rows.length - 1].created_at : null;
  return ok({ posts, nextCursor, locked: false });
});
