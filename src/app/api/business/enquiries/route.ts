import { z } from 'zod';
import { db, must } from '@/lib/server/db';
import { badRequest, ok, route } from '@/lib/server/http';
import { loadAuthors } from '@/lib/server/social';
import { requireBusiness, toEnquiry, type EnquiryRow } from '@/lib/server/business';

const query = z.object({ status: z.enum(['all', 'new', 'replied', 'completed', 'declined']).default('all') });

/** Lead inbox: enquiries from travellers, newest first, with who sent them and what they asked about. */
export const GET = route(async (req) => {
  const me = await requireBusiness(req);
  const parsed = query.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!parsed.success) throw badRequest('Invalid status.');
  let q = db().from('enquiries').select('*').eq('business_id', me.userId).order('created_at', { ascending: false }).limit(200);
  if (parsed.data.status !== 'all') q = q.eq('status', parsed.data.status);
  const rows = must(await q) as EnquiryRow[];

  const offeringIds = [...new Set(rows.map((r) => r.offering_id).filter(Boolean))] as string[];
  const offerIds = [...new Set(rows.map((r) => r.offer_id).filter(Boolean))] as string[];
  const [travellers, offerings, offers, counts] = await Promise.all([
    loadAuthors(rows.map((r) => r.traveller_id)),
    offeringIds.length ? db().from('business_offerings').select('id, title').in('id', offeringIds) : Promise.resolve({ data: [], error: null }),
    offerIds.length ? db().from('business_offers').select('id, title').in('id', offerIds) : Promise.resolve({ data: [], error: null }),
    db().from('enquiries').select('status').eq('business_id', me.userId).eq('status', 'new'),
  ]);
  const titles = new Map([...(must(offerings) as { id: string; title: string }[]), ...(must(offers) as { id: string; title: string }[])].map((o) => [o.id, o.title]));

  return ok({
    unread: (must(counts) as unknown[]).length,
    enquiries: rows.map((r) => ({
      ...toEnquiry(r),
      traveller: travellers.get(r.traveller_id) ?? null,
      offeringTitle: r.offering_id ? (titles.get(r.offering_id) ?? null) : null,
      offerTitle: r.offer_id ? (titles.get(r.offer_id) ?? null) : null,
    })),
  });
});
