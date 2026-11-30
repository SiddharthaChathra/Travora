import { requireUser } from '@/lib/server/auth';
import { db, must } from '@/lib/server/db';
import { notFound, ok, route, uuidParam } from '@/lib/server/http';

type Ctx = { params: Promise<{ id: string }> };

/** Delete one of your stories (active or archived). */
export const DELETE = route<Ctx>(async (req, ctx) => {
  const me = requireUser(req);
  const id = await uuidParam(ctx.params, 'story id');
  const gone = must(await db().from('stories').delete().eq('id', id).eq('user_id', me.userId).select('id')) as unknown[];
  if (gone.length === 0) throw notFound('Story not found.');
  return ok({ deleted: id });
});
