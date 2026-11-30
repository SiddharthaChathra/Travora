import type { NextRequest } from 'next/server';
import { db, must } from '@/lib/server/db';
import { uuidParam, ok, route } from '@/lib/server/http';
import { requireUser } from '@/lib/server/auth';
import { rateLimit } from '@/lib/server/rate-limit';
import { notify, requireVisiblePost } from '@/lib/server/social';
import { getPrefsMany } from '@/lib/server/settings';

type Ctx = { params: Promise<{ id: string }> };

async function setLiked(req: NextRequest, ctx: Ctx, liked: boolean) {
  const user = requireUser(req);
  const id = await uuidParam(ctx.params, 'post id');
  await rateLimit('write', user.userId);
  const post = await requireVisiblePost(id, user.userId);

  if (liked) {
    const { error } = await db().from('post_likes').insert({ post_id: id, user_id: user.userId });
    if (error && error.code !== '23505') throw error; // already liked → idempotent
    if (!error) await notify(post.author_id, user.userId, 'like', id);
  } else {
    must(await db().from('post_likes').delete().eq('post_id', id).eq('user_id', user.userId));
  }

  const fresh = must(await db().from('posts').select('likes_count').eq('id', id).single()) as { likes_count: number };
  // Same rule as the feed: hidden when the author or the viewer hides like counts (never from the author).
  const prefs = await getPrefsMany([post.author_id, user.userId]);
  const hidden = post.author_id !== user.userId && (prefs.get(user.userId)!.hideLikeCounts || prefs.get(post.author_id)!.hideMyLikeCounts);
  return ok({ liked, likes: hidden ? null : fresh.likes_count, likesHidden: hidden });
}

export const POST = route<Ctx>((req, ctx) => setLiked(req, ctx, true));
export const DELETE = route<Ctx>((req, ctx) => setLiked(req, ctx, false));
