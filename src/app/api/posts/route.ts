import { db, must } from '@/lib/server/db';
import { badRequest, ok, parseJson, route } from '@/lib/server/http';
import { requireUser } from '@/lib/server/auth';
import { rateLimit } from '@/lib/server/rate-limit';
import { isOwnMediaUrl } from '@/lib/server/storage';
import { notifyMentions, toClientPosts, type DbPost } from '@/lib/server/social';
import { createPostSchema } from '@/lib/validations';

const hashtags = (caption: string) =>
  [...new Set((caption.match(/#[\p{L}\p{N}_]{1,50}/gu) ?? []).map((t) => t.slice(1).toLowerCase()))].slice(0, 30);

export const POST = route(async (req) => {
  const user = requireUser(req);
  await rateLimit('write', user.userId);
  const input = await parseJson(req, createPostSchema);

  // Only media we stored (validated + EXIF-stripped) may be attached.
  if (!input.media.every((m) => isOwnMediaUrl(m.url))) {
    throw badRequest('Please upload media through Travora before posting.');
  }
  if (input.kind !== 'post' && !input.media.some((m) => m.type === 'video')) {
    throw badRequest('Reels and vlogs need a video.');
  }

  const tags = [...new Set([...(input.tags ?? []).map((t) => t.replace(/^#/, '').toLowerCase()), ...hashtags(input.caption)])];
  const post = must(
    await db()
      .from('posts')
      .insert({
        author_id: user.userId,
        kind: input.kind,
        caption: input.caption,
        location: input.location || null,
        media: input.media,
        tags,
      })
      .select('*')
      .single(),
  ) as DbPost;

  await notifyMentions(input.caption, user.userId, post.id);
  const [clientPost] = await toClientPosts([post], user.userId);
  return ok({ post: clientPost }, { status: 201 });
});
