import { db, must } from '@/lib/server/db';
import { badRequest, ok, route } from '@/lib/server/http';
import { currentUser } from '@/lib/server/auth';
import { toClientPosts, type DbPost } from '@/lib/server/social';
import { feedQuerySchema } from '@/lib/validations';

/** Newest-first feed of posts the viewer is allowed to see. `kind=reel` returns reels. */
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

  const feed = await toClientPosts(posts, viewerId);
  const nextCursor = posts.length === parsed.data.limit ? posts[posts.length - 1].created_at : null;
  return ok({ feed, nextCursor });
});
