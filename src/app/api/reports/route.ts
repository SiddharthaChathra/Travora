import { db } from '@/lib/server/db';
import { badRequest, ok, parseJson, route } from '@/lib/server/http';
import { audit, requireUser } from '@/lib/server/auth';
import { rateLimit } from '@/lib/server/rate-limit';
import { reportSchema } from '@/lib/validations';

const TABLE = { review: 'reviews', post: 'posts', comment: 'comments', user: 'users' } as const;

/** Report a review, post, comment or account for moderation. One report per person per item. */
export const POST = route(async (req) => {
  const me = requireUser(req);
  await rateLimit('report', me.userId);
  const input = await parseJson(req, reportSchema);
  const { data: target } = await db().from(TABLE[input.targetType]).select('id').eq('id', input.targetId).maybeSingle();
  if (!target) throw badRequest('That item no longer exists.');
  const { error } = await db()
    .from('reports')
    .upsert(
      { reporter_id: me.userId, target_type: input.targetType, target_id: input.targetId, reason: input.reason, details: input.details ?? null },
      { onConflict: 'reporter_id,target_type,target_id', ignoreDuplicates: true },
    );
  if (error) throw error;
  await audit('report.created', { userId: me.userId, req, metadata: { targetType: input.targetType, targetId: input.targetId, reason: input.reason } });
  return ok({ message: 'Thanks. Our team will review it.' }, { status: 201 });
});
