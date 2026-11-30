import { requireUser } from '@/lib/server/auth';
import { db, must } from '@/lib/server/db';
import { badRequest, ok, parseJson, route } from '@/lib/server/http';
import { rateLimit } from '@/lib/server/rate-limit';
import { creatorVerificationSchema } from '@/lib/validations';

interface Row {
  category: string;
  links: string[];
  about: string;
  status: 'pending' | 'verified' | 'rejected' | 'unverified';
  review_note: string | null;
  submitted_at: string;
  reviewed_at: string | null;
}

const toClient = (r: Row | null) =>
  r && { category: r.category, links: r.links, about: r.about, status: r.status, reviewNote: r.review_note, submittedAt: r.submitted_at, reviewedAt: r.reviewed_at };

async function account(userId: string) {
  return must(await db().from('users').select('role, traveller_type, is_verified').eq('id', userId).single()) as {
    role: 'traveller' | 'business';
    traveller_type: 'normal' | 'vlogger' | null;
    is_verified: boolean;
  };
}

/** Your creator verification request, if any, and whether your account can apply. */
export const GET = route(async (req) => {
  const me = requireUser(req);
  const [acc, row] = await Promise.all([
    account(me.userId),
    db().from('creator_verifications').select('category, links, about, status, review_note, submitted_at, reviewed_at').eq('user_id', me.userId).maybeSingle(),
  ]);
  return ok({ eligible: acc.role === 'traveller' && acc.traveller_type === 'vlogger', verified: acc.is_verified, request: toClient(must(row) as Row | null) });
});

/** Apply (or re-apply after a rejection). Staff review it in /admin/creators. */
export const POST = route(async (req) => {
  const me = requireUser(req);
  await rateLimit('write', me.userId);
  const input = await parseJson(req, creatorVerificationSchema);
  const acc = await account(me.userId);
  if (acc.role !== 'traveller' || acc.traveller_type !== 'vlogger') {
    throw badRequest('Only creator accounts can apply. Switch to a Creator account in Settings → Account type first.');
  }
  if (acc.is_verified) throw badRequest('Your account is already verified.');
  const existing = must(await db().from('creator_verifications').select('status').eq('user_id', me.userId).maybeSingle()) as { status: string } | null;
  if (existing?.status === 'pending') throw badRequest('Your request is already waiting for review.');

  const row = must(
    await db()
      .from('creator_verifications')
      .upsert({
        user_id: me.userId,
        category: input.category,
        links: input.links,
        about: input.about,
        status: 'pending',
        review_note: null,
        submitted_at: new Date().toISOString(),
        reviewed_at: null,
        reviewed_by: null,
      })
      .select('category, links, about, status, review_note, submitted_at, reviewed_at')
      .single(),
  ) as Row;
  return ok({ request: toClient(row) }, { status: 201 });
});
