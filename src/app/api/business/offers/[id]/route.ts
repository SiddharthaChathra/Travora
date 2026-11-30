import { db, must } from '@/lib/server/db';
import { notFound, ok, route, uuidParam } from '@/lib/server/http';
import { requireBusiness } from '@/lib/server/business';

type Ctx = { params: Promise<{ id: string }> };

/** End an offer now (kept for analytics/history), or delete it if it never started. */
export const DELETE = route<Ctx>(async (req, ctx) => {
  const me = await requireBusiness(req);
  const id = await uuidParam(ctx.params, 'offer');
  const offer = must(await db().from('business_offers').select('starts_at').eq('id', id).eq('business_id', me.userId).maybeSingle()) as
    | { starts_at: string }
    | null;
  if (!offer) throw notFound('Offer not found.');
  const now = new Date();
  if (new Date(offer.starts_at) > now) {
    must(await db().from('business_offers').delete().eq('id', id).eq('business_id', me.userId));
  } else {
    must(await db().from('business_offers').update({ ends_at: now.toISOString() }).eq('id', id).eq('business_id', me.userId));
  }
  return ok({});
});
