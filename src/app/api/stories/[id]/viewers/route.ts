import { requireUser } from '@/lib/server/auth';
import { db, must } from '@/lib/server/db';
import { notFound, ok, route, uuidParam } from '@/lib/server/http';

type Ctx = { params: Promise<{ id: string }> };

/** Who has seen one of your stories, most recent first. Only the story's owner can ask. */
export const GET = route<Ctx>(async (req, ctx) => {
  const me = requireUser(req);
  const id = await uuidParam(ctx.params, 'story id');
  const story = must(await db().from('stories').select('user_id').eq('id', id).maybeSingle()) as { user_id: string } | null;
  if (!story || story.user_id !== me.userId) throw notFound('Story not found.');
  const rows = must(
    await db()
      .from('story_views')
      .select('viewed_at, users!story_views_viewer_id_fkey(username, full_name, avatar_url)')
      .eq('story_id', id)
      .order('viewed_at', { ascending: false })
      .limit(500),
  ) as unknown as { viewed_at: string; users: { username: string; full_name: string; avatar_url: string | null } | null }[];
  const viewers = rows.filter((r) => r.users).map((r) => ({ username: r.users!.username, name: r.users!.full_name, avatar: r.users!.avatar_url, viewedAt: r.viewed_at }));
  return ok({ viewers, count: viewers.length });
});
