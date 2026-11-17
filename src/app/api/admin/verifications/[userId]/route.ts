import { db, must } from '@/lib/server/db';
import { badRequest, notFound, ok, parseJson, route, uuidParam } from '@/lib/server/http';
import { audit } from '@/lib/server/auth';
import { requireAdmin } from '@/lib/server/admin';
import { rateLimit } from '@/lib/server/rate-limit';
import { notify } from '@/lib/server/social';
import { reviewOutcome, type VerificationStatus } from '@/lib/verification';
import { reviewDecisionSchema } from '@/lib/validations';

type Ctx = { params: Promise<{ userId: string }> };

/** Approve, reject (with a reason) or revoke a business's verification. */
export const POST = route<Ctx>(async (req, ctx) => {
  const admin = await requireAdmin(req);
  await rateLimit('write', admin.userId);
  const userId = await uuidParam(ctx.params.then((p) => ({ id: p.userId })), 'business');
  const { decision, note } = await parseJson(req, reviewDecisionSchema);

  const current = must(
    await db().from('business_profiles').select('verification_status').eq('user_id', userId).maybeSingle(),
  ) as { verification_status: VerificationStatus } | null;
  if (!current) throw notFound('Business not found.');

  const outcome = reviewOutcome(current.verification_status, decision, note);
  if (!outcome.ok) throw badRequest(outcome.error);

  // Only update if the status is still what we checked (two reviewers at once).
  const updated = must(
    await db()
      .from('business_profiles')
      .update({
        verification_status: outcome.status,
        review_note: outcome.note,
        reviewed_at: new Date().toISOString(),
        reviewed_by: admin.userId,
      })
      .eq('user_id', userId)
      .eq('verification_status', current.verification_status)
      .select('user_id'),
  ) as { user_id: string }[];
  if (updated.length === 0) throw badRequest('Someone else just reviewed this business. Refresh the list.');

  // The verified tick on posts and profiles follows the business verification.
  must(await db().from('users').update({ is_verified: outcome.status === 'verified' }).eq('id', userId));

  await notify(userId, admin.userId, outcome.status === 'verified' ? 'business_verified' : 'business_rejected');
  await audit(`admin.business_${decision}`, { userId: admin.userId, req, metadata: { businessUserId: userId, note: outcome.note } });
  return ok({ status: outcome.status });
});
