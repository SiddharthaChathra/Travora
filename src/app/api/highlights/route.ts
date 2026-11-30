import { z } from 'zod';
import { requireUser } from '@/lib/server/auth';
import { db, must } from '@/lib/server/db';
import { badRequest, ok, parseJson, route } from '@/lib/server/http';
import { rateLimit } from '@/lib/server/rate-limit';

const highlightBody = z.object({
  title: z.string().trim().min(1, 'Give it a name.').max(30),
  storyIds: z.array(z.string().uuid()).min(1, 'Choose at least one story.').max(100),
});

/** Your highlights, with which stories are in each (for managing them). */
export const GET = route(async (req) => {
  const me = requireUser(req);
  const rows = must(await db().from('story_highlights').select('id, title, story_highlight_items(story_id)').eq('user_id', me.userId).order('created_at')) as unknown as {
    id: string;
    title: string;
    story_highlight_items: { story_id: string }[];
  }[];
  return ok({ highlights: rows.map((h) => ({ id: h.id, title: h.title, storyIds: h.story_highlight_items.map((i) => i.story_id) })) });
});

/** Make a highlight from your own stories (active or archived). */
export const POST = route(async (req) => {
  const me = requireUser(req);
  await rateLimit('write', me.userId);
  const { title, storyIds } = await parseJson(req, highlightBody);
  const own = must(await db().from('stories').select('id').eq('user_id', me.userId).in('id', storyIds)) as { id: string }[];
  if (own.length !== new Set(storyIds).size) throw badRequest('You can only add your own stories.');
  const h = must(await db().from('story_highlights').insert({ user_id: me.userId, title }).select('id, title').single()) as { id: string; title: string };
  must(await db().from('story_highlight_items').insert(own.map((s) => ({ highlight_id: h.id, story_id: s.id }))));
  return ok({ highlight: { ...h, storyIds: own.map((s) => s.id) } }, { status: 201 });
});
