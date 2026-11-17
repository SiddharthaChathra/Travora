import { db, must } from '@/lib/server/db';
import { badRequest, ok, route } from '@/lib/server/http';
import { requireAdmin } from '@/lib/server/admin';
import { gstinProblem } from '@/lib/gstin';
import { verificationListSchema } from '@/lib/validations';

interface Row {
  user_id: string;
  business_type: 'agency' | 'hotel' | 'restaurant';
  business_name: string;
  registration_number: string;
  gst_number: string | null;
  phone: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  website_url: string | null;
  verification_status: 'pending' | 'verified' | 'rejected';
  submitted_at: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  users: { username: string; full_name: string; email: string; created_at: string } | null;
}

/** Admin review queue. Oldest submissions first, so nobody waits longest. */
export const GET = route(async (req) => {
  await requireAdmin(req);
  const parsed = verificationListSchema.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!parsed.success) throw badRequest('Invalid status filter.');
  const { status } = parsed.data;

  const rows = must(
    await db()
      .from('business_profiles')
      .select('user_id, business_type, business_name, registration_number, gst_number, phone, address, latitude, longitude, website_url, verification_status, submitted_at, reviewed_at, review_note, users!business_profiles_user_id_fkey(username, full_name, email, created_at)')
      .eq('verification_status', status)
      .order(status === 'pending' ? 'submitted_at' : 'reviewed_at', { ascending: status === 'pending', nullsFirst: false })
      .limit(100),
  ) as unknown as Row[];

  const businesses = rows.map((r) => ({
    userId: r.user_id,
    username: r.users?.username ?? '',
    ownerName: r.users?.full_name ?? '',
    email: r.users?.email ?? '',
    accountCreatedAt: r.users?.created_at ?? null,
    businessType: r.business_type,
    businessName: r.business_name,
    registrationNumber: r.registration_number,
    gstNumber: r.gst_number,
    /** Offline check only (format, state code, check digit). */
    gstCheck: r.gst_number ? (gstinProblem(r.gst_number) ?? 'valid') : 'none',
    phone: r.phone,
    address: r.address,
    latitude: r.latitude,
    longitude: r.longitude,
    websiteUrl: r.website_url,
    status: r.verification_status,
    submittedAt: r.submitted_at,
    reviewedAt: r.reviewed_at,
    reviewNote: r.review_note,
  }));
  return ok({ businesses });
});
