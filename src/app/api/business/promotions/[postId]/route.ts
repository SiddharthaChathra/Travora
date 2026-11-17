import { db, must } from '@/lib/server/db';
import { notFound, ok, route, uuidParam } from '@/lib/server/http';
import { requireBusiness } from '@/lib/server/business';

type Ctx = { params: Promise<{ postId: string }> };

/** Stop promoting a post now. */
export const DELETE = route<Ctx>(async (req, ctx) => {
  const me = await requireBusiness(req);
  const id = await uuidParam(ctx.params.then((p) => ({ id: p.postId })), 'post');
  const rows = must(await db().from('posts').update({ promoted_until: null }).eq('id', id).eq('author_id', me.userId).select('id')) as { id: string }[];
  if (!rows.length) throw notFound('Post not found.');
  return ok({});
});
