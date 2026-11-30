import { db, must } from '@/lib/server/db';
import { badRequest, notFound, ok, parseJson, route, uuidParam } from '@/lib/server/http';
import { audit } from '@/lib/server/auth';
import { requireAdmin } from '@/lib/server/admin';
import { moderationSchema } from '@/lib/validations';

type Ctx = { params: Promise<{ id: string }> };

/**
 * Resolve every report about the same item at once:
 * - dismiss: nothing wrong
 * - hide / restore: reviews only (kept for the record, excluded from ratings and rankings)
 * - remove: delete a post or comment
 */
export const POST = route<Ctx>(async (req, ctx) => {
  const admin = await requireAdmin(req);
  const id = await uuidParam(ctx.params, 'report');
  const { action, note } = await parseJson(req, moderationSchema);
  const report = must(await db().from('reports').select('target_type, target_id').eq('id', id).maybeSingle()) as
    | { target_type: 'review' | 'post' | 'comment' | 'user'; target_id: string }
    | null;
  if (!report) throw notFound('Report not found.');
  const { target_type: type, target_id: targetId } = report;

  if (action === 'hide' || action === 'restore') {
    if (type !== 'review') throw badRequest('Only reviews can be hidden or restored.');
    must(await db().from('reviews').update({ status: action === 'hide' ? 'hidden' : 'visible' }).eq('id', targetId));
  } else if (action === 'remove') {
    if (type !== 'post' && type !== 'comment') throw badRequest('Only posts and comments can be removed.');
    must(await db().from(type === 'post' ? 'posts' : 'comments').delete().eq('id', targetId));
  }

  must(
    await db()
      .from('reports')
      .update({ status: action === 'dismiss' || action === 'restore' ? 'dismissed' : 'actioned', resolved_by: admin.userId, resolved_at: new Date().toISOString() })
      .eq('target_type', type)
      .eq('target_id', targetId)
      .eq('status', 'open'),
  );
  await audit(`admin.report_${action}`, { userId: admin.userId, req, metadata: { targetType: type, targetId, note: note ?? null } });
  return ok({ action });
});
