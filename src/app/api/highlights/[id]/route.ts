import { z } from 'zod';
import { requireUser } from '@/lib/server/auth';
import { db, must } from '@/lib/server/db';
import { badRequest, notFound, ok, parseJson, route, uuidParam } from '@/lib/server/http';
import { rateLimit } from '@/lib/server/rate-limit';

type Ctx = { params: Promise<{ id: string }> };

const patchBody = z.object({
  title: z.string().trim().min(1).max(30).optional(),
  add: z.array(z.string().uuid()).max(100).optional(),
  remove: z.array(z.string().uuid()).max(100).optional(),
});

async function ownHighlight(userId: string, id: string) {
  const h = must(await db().from('story_highlights').select('id').eq('id', id).eq('user_id', userId).maybeSingle());
  if (!h) throw notFound('Highlight not found.');
}

/** Rename a highlight, or add/remove stories. */
export const PATCH = route<Ctx>(async (req, ctx) => {
  const me = requireUser(req);
  await rateLimit('write', me.userId);
  const id = await uuidParam(ctx.params, 'highlight id');
  await ownHighlight(me.userId, id);
  const { title, add, remove } = await parseJson(req, patchBody);
  if (title) must(await db().from('story_highlights').update({ title }).eq('id', id));
  if (add?.length) {
    const own = must(await db().from('stories').select('id').eq('user_id', me.userId).in('id', add)) as { id: string }[];
    if (own.length !== new Set(add).size) throw badRequest('You can only add your own stories.');
    must(await db().from('story_highlight_items').upsert(own.map((s) => ({ highlight_id: id, story_id: s.id })), { ignoreDuplicates: true }));
  }
  if (remove?.length) must(await db().from('story_highlight_items').delete().eq('highlight_id', id).in('story_id', remove));
  return ok({ updated: id });
});

export const DELETE = route<Ctx>(async (req, ctx) => {
  const me = requireUser(req);
  const id = await uuidParam(ctx.params, 'highlight id');
  await ownHighlight(me.userId, id);
  must(await db().from('story_highlights').delete().eq('id', id));
  return ok({ deleted: id });
});
