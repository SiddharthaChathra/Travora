import { db, must } from '@/lib/server/db';
import { notFound, ok, route, uuidParam } from '@/lib/server/http';
import { requireUser } from '@/lib/server/auth';

type Ctx = { params: Promise<{ id: string }> };

/** Authors can delete their own review. */
export const DELETE = route<Ctx>(async (req, ctx) => {
  const me = requireUser(req);
  const id = await uuidParam(ctx.params, 'review');
  const deleted = must(await db().from('reviews').delete().eq('id', id).eq('author_id', me.userId).select('id')) as { id: string }[];
  if (deleted.length === 0) throw notFound('Review not found.');
  return ok({});
});
