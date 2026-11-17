import { db, must } from '@/lib/server/db';
import { badRequest, ok, parseJson, route } from '@/lib/server/http';
import { rateLimit } from '@/lib/server/rate-limit';
import { requireBusiness, toOffer, type OfferRow } from '@/lib/server/business';
import { offerSchema } from '@/lib/validations';

const MAX_LIVE_OFFERS = 10;

/** The owner's offers: live, scheduled and recently ended (last 90 days). */
export const GET = route(async (req) => {
  const me = await requireBusiness(req);
  const since = new Date(Date.now() - 90 * 86_400_000).toISOString();
  const rows = must(await db().from('business_offers').select('*').eq('business_id', me.userId).gt('ends_at', since).order('ends_at')) as OfferRow[];
  return ok({ offers: rows.map(toOffer) });
});

export const POST = route(async (req) => {
  const me = await requireBusiness(req);
  await rateLimit('write', me.userId);
  const input = await parseJson(req, offerSchema);
  const now = new Date().toISOString();
  const { count } = await db().from('business_offers').select('id', { count: 'exact', head: true }).eq('business_id', me.userId).gt('ends_at', now);
  if ((count ?? 0) >= MAX_LIVE_OFFERS) throw badRequest(`You can have up to ${MAX_LIVE_OFFERS} running or scheduled offers.`);
  if (input.offeringId) {
    const o = must(await db().from('business_offerings').select('id').eq('id', input.offeringId).eq('business_id', me.userId).maybeSingle());
    if (!o) throw badRequest('That item isn’t one of yours.');
  }
  const row = must(
    await db()
      .from('business_offers')
      .insert({
        business_id: me.userId,
        title: input.title,
        description: input.description,
        discount_label: input.discountLabel || null,
        code: input.code ? input.code.toUpperCase() : null,
        offering_id: input.offeringId ?? null,
        starts_at: input.startsAt ?? now,
        ends_at: input.endsAt,
      })
      .select('*')
      .single(),
  ) as OfferRow;
  return ok({ offer: toOffer(row) }, { status: 201 });
});
