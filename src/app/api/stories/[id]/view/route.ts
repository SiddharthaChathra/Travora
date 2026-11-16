import { db, must } from '@/lib/server/db';
import { notFound, ok, route, uuidParam } from '@/lib/server/http';
import { requireUser } from '@/lib/server/auth';

type Ctx = { params: Promise<{ id: string }> };

/** Marks a story as seen by the current user (only if they're allowed to see it). */
export const POST = route<Ctx>(async (req, ctx) => {
  const me = requireUser(req);
  const id = await uuidParam(ctx.params, 'story id');
  const visible = must(await db().rpc('visible_stories', { p_viewer: me.userId })) as { id: string }[];
  if (!visible.some((s) => s.id === id)) throw notFound('Story not found.');
  const { error } = await db().from('story_views').insert({ story_id: id, viewer_id: me.userId });
  if (error && error.code !== '23505') throw error;
  return ok({});
});
