import { db, must } from '@/lib/server/db';
import { notFound, ok, parseJson, route, uuidParam } from '@/lib/server/http';
import { rateLimit } from '@/lib/server/rate-limit';
import { assertOwnMedia, requireBusiness, toOffering, type OfferingRow } from '@/lib/server/business';
import { offeringSchema } from '@/lib/validations';

type Ctx = { params: Promise<{ id: string }> };

/** Replace an offering's details (only the owner's own offerings). */
export const PUT = route<Ctx>(async (req, ctx) => {
  const me = await requireBusiness(req);
  await rateLimit('write', me.userId);
  const id = await uuidParam(ctx.params, 'offering');
  const input = await parseJson(req, offeringSchema);
  assertOwnMedia(input.photos);
  const rows = must(
    await db()
      .from('business_offerings')
      .update({
        kind: input.kind,
        title: input.title,
        description: input.description,
        price_from: input.priceFrom ?? null,
        price_to: input.priceTo ?? null,
        price_unit: input.priceUnit || null,
        duration_days: input.durationDays ?? null,
        photos: input.photos,
        is_active: input.isActive,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .eq('business_id', me.userId)
      .select('*'),
  ) as OfferingRow[];
  if (!rows.length) throw notFound('Item not found.');
  return ok({ offering: toOffering(rows[0]) });
});

export const DELETE = route<Ctx>(async (req, ctx) => {
  const me = await requireBusiness(req);
  const id = await uuidParam(ctx.params, 'offering');
  const rows = must(await db().from('business_offerings').delete().eq('id', id).eq('business_id', me.userId).select('id')) as { id: string }[];
  if (!rows.length) throw notFound('Item not found.');
  return ok({});
});
