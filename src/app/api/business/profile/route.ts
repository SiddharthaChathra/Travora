import { db, must } from '@/lib/server/db';
import { forbidden, notFound, ok, parseJson, route } from '@/lib/server/http';
import { audit, loadClientUser, requireUser } from '@/lib/server/auth';
import { rateLimit } from '@/lib/server/rate-limit';
import { IDENTITY_FIELDS, statusAfterEdit, type VerificationStatus } from '@/lib/verification';
import { businessProfileSchema } from '@/lib/validations';

/**
 * Update the business's details. A rejected business is resubmitted for review;
 * a verified business that changes what the reviewer checked goes back to pending.
 */
export const PUT = route(async (req) => {
  const me = requireUser(req);
  await rateLimit('write', me.userId);
  const input = await parseJson(req, businessProfileSchema);

  const current = must(await db().from('business_profiles').select('*').eq('user_id', me.userId).maybeSingle()) as
    | (Record<(typeof IDENTITY_FIELDS)[number], unknown> & { verification_status: VerificationStatus })
    | null;
  if (!current) {
    const role = must(await db().from('users').select('role').eq('id', me.userId).maybeSingle()) as { role: string } | null;
    throw role?.role === 'business' ? notFound('Business profile not found.') : forbidden('Only business accounts have a business profile.');
  }

  const next = {
    business_type: input.businessType,
    business_name: input.businessName,
    registration_number: input.registrationNumber,
    gst_number: input.gstNumber ?? null,
    phone: input.phone,
    address: input.address,
    latitude: input.latitude,
    longitude: input.longitude,
    website_url: input.websiteUrl ?? null,
    booking_model: input.bookingModel,
  };
  const identityChanged = IDENTITY_FIELDS.some((k) => String(current[k] ?? '') !== String(next[k] ?? ''));
  const status = statusAfterEdit(current.verification_status, identityChanged);
  const resubmitted = status === 'pending' && current.verification_status !== 'pending';

  must(
    await db()
      .from('business_profiles')
      .update({
        ...next,
        verification_status: status,
        updated_at: new Date().toISOString(),
        ...(resubmitted ? { submitted_at: new Date().toISOString(), review_note: null, reviewed_at: null, reviewed_by: null } : {}),
      })
      .eq('user_id', me.userId),
  );
  if (current.verification_status === 'verified' && status !== 'verified') {
    must(await db().from('users').update({ is_verified: false }).eq('id', me.userId));
  }
  await audit(resubmitted ? 'business.resubmitted' : 'business.updated', { userId: me.userId, req, metadata: { identityChanged, status } });
  return ok({ user: await loadClientUser(me.userId), resubmitted });
});
