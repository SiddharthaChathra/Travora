import { db, must } from '@/lib/server/db';
import { badRequest, ok, parseJson, route } from '@/lib/server/http';
import { rateLimit } from '@/lib/server/rate-limit';
import { assertOwnMedia, requireBusiness, toOffering, type OfferingRow } from '@/lib/server/business';
import { offeringSchema } from '@/lib/validations';

const MAX_OFFERINGS = 100;

/** All of the owner's offerings, including hidden ones. */
export const GET = route(async (req) => {
  const me = await requireBusiness(req);
  const rows = must(await db().from('business_offerings').select('*').eq('business_id', me.userId).order('sort_order').order('created_at')) as OfferingRow[];
  return ok({ offerings: rows.map(toOffering) });
});

export const POST = route(async (req) => {
  const me = await requireBusiness(req);
  await rateLimit('write', me.userId);
  const input = await parseJson(req, offeringSchema);
  assertOwnMedia(input.photos);
  const { count } = await db().from('business_offerings').select('id', { count: 'exact', head: true }).eq('business_id', me.userId);
  if ((count ?? 0) >= MAX_OFFERINGS) throw badRequest(`You can list up to ${MAX_OFFERINGS} items.`);

  const row = must(
    await db()
      .from('business_offerings')
      .insert({
        business_id: me.userId,
        kind: input.kind,
        title: input.title,
        description: input.description,
        price_from: input.priceFrom ?? null,
        price_to: input.priceTo ?? null,
        price_unit: input.priceUnit || null,
        duration_days: input.durationDays ?? null,
        photos: input.photos,
        is_active: input.isActive,
        sort_order: count ?? 0,
      })
      .select('*')
      .single(),
  ) as OfferingRow;
  return ok({ offering: toOffering(row) }, { status: 201 });
});
