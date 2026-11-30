import { db, must } from '@/lib/server/db';
import { badRequest, ok, parseJson, route } from '@/lib/server/http';
import { requireUser } from '@/lib/server/auth';
import { rateLimit } from '@/lib/server/rate-limit';
import { isOwnMediaUrl } from '@/lib/server/storage';
import { loadAuthors } from '@/lib/server/social';
import { createStorySchema } from '@/lib/validations';

interface DbStory {
  id: string;
  user_id: string;
  media_url: string;
  media_type: 'image' | 'video';
  caption: string | null;
  created_at: string;
  expires_at: string;
  audience: 'everyone' | 'close_friends';
}

/** Active stories from the viewer and the accounts they follow, grouped per author. */
export const GET = route(async (req) => {
  const me = requireUser(req);
  const stories = must(await db().rpc('visible_stories', { p_viewer: me.userId })) as DbStory[];
  if (stories.length === 0) return ok({ stories: [] });

  const ids = stories.map((s) => s.id);
  const [authors, views] = await Promise.all([
    loadAuthors(stories.map((s) => s.user_id)),
    db().from('story_views').select('story_id').eq('viewer_id', me.userId).in('story_id', ids),
  ]);
  const seen = new Set((must(views) as { story_id: string }[]).map((v) => v.story_id));

  const groups = new Map<string, { user: unknown; hasUnseen: boolean; items: unknown[] }>();
  for (const s of stories) {
    const user = authors.get(s.user_id);
    if (!user) continue;
    const group = groups.get(s.user_id) ?? { user, hasUnseen: false, items: [] };
    group.items.push({ id: s.id, mediaUrl: s.media_url, mediaType: s.media_type, caption: s.caption, createdAt: s.created_at, seen: seen.has(s.id), closeFriends: s.audience === 'close_friends' });
    if (!seen.has(s.id)) group.hasUnseen = true;
    groups.set(s.user_id, group);
  }
  // Own stories first, then unseen, then seen.
  const sorted = [...groups.entries()]
    .sort(([a, ga], [b, gb]) => (a === me.userId ? -1 : b === me.userId ? 1 : Number(gb.hasUnseen) - Number(ga.hasUnseen)))
    .map(([, g]) => g);
  return ok({ stories: sorted });
});

export const POST = route(async (req) => {
  const me = requireUser(req);
  await rateLimit('write', me.userId);
  const input = await parseJson(req, createStorySchema);
  if (!isOwnMediaUrl(input.mediaUrl)) throw badRequest('Please upload media through Travora first.');

  const story = must(
    await db()
      .from('stories')
      .insert({ user_id: me.userId, media_url: input.mediaUrl, media_type: input.mediaType, caption: input.caption ?? null, audience: input.audience })
      .select('id, media_url, media_type, caption, created_at, expires_at, audience')
      .single(),
  ) as Omit<DbStory, 'user_id'>;
  return ok({ story }, { status: 201 });
});
