import { db, must } from '@/lib/server/db';
import { ok, route } from '@/lib/server/http';
import { requireUser } from '@/lib/server/auth';
import { loadAuthors } from '@/lib/server/social';
import { toEnquiry, type EnquiryRow } from '@/lib/server/business';

/** The traveller's own enquiries and the businesses' replies. */
export const GET = route(async (req) => {
  const me = requireUser(req);
  const rows = must(
    await db().from('enquiries').select('*').eq('traveller_id', me.userId).order('created_at', { ascending: false }).limit(100),
  ) as EnquiryRow[];
  const businesses = await loadAuthors(rows.map((r) => r.business_id));
  return ok({ enquiries: rows.map((r) => ({ ...toEnquiry(r), business: businesses.get(r.business_id) ?? null })) });
});
