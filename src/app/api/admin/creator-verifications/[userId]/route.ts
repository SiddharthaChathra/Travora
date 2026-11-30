import { db, must } from '@/lib/server/db';
import { badRequest, notFound, ok, parseJson, route, uuidParam } from '@/lib/server/http';
import { audit } from '@/lib/server/auth';
import { requireAdmin } from '@/lib/server/admin';
import { rateLimit } from '@/lib/server/rate-limit';
import { notify } from '@/lib/server/social';
import { reviewOutcome, type VerificationStatus } from '@/lib/verification';
import { reviewDecisionSchema } from '@/lib/validations';

type Ctx = { params: Promise<{ userId: string }> };

/** Approve, reject (with a reason) or revoke a creator's verified badge. */
export const POST = route<Ctx>(async (req, ctx) => {
  const admin = await requireAdmin(req);
  await rateLimit('write', admin.userId);
  const userId = await uuidParam(ctx.params.then((p) => ({ id: p.userId })), 'creator');
  const { decision, note } = await parseJson(req, reviewDecisionSchema);

  const current = must(await db().from('creator_verifications').select('status').eq('user_id', userId).maybeSingle()) as { status: VerificationStatus } | null;
  if (!current) throw notFound('Request not found.');
  const outcome = reviewOutcome(current.status, decision, note);
  if (!outcome.ok) throw badRequest(outcome.error.replace(/business(es)?/g, (m) => (m === 'business' ? 'creator' : 'requests')));

  const updated = must(
    await db()
      .from('creator_verifications')
      .update({ status: outcome.status, review_note: outcome.note, reviewed_at: new Date().toISOString(), reviewed_by: admin.userId })
      .eq('user_id', userId)
      .eq('status', current.status)
      .select('user_id'),
  ) as unknown[];
  if (updated.length === 0) throw badRequest('Someone else just reviewed this request. Refresh the list.');

  must(await db().from('users').update({ is_verified: outcome.status === 'verified' }).eq('id', userId));
  await notify(userId, admin.userId, outcome.status === 'verified' ? 'creator_verified' : 'creator_rejected');
  await audit(`admin.creator_${decision}`, { userId: admin.userId, req, metadata: { creatorUserId: userId, note: outcome.note } });
  return ok({ status: outcome.status });
});
