import { db, must } from '@/lib/server/db';
import { ok, parseJson, route } from '@/lib/server/http';
import { loadClientUser } from '@/lib/server/auth';
import { rateLimit } from '@/lib/server/rate-limit';
import { assertOwnMedia, requireBusiness } from '@/lib/server/business';
import { businessDetailsSchema } from '@/lib/validations';

/** Profile content (description, hours, amenities, price range, WhatsApp, photos). Doesn't affect verification. */
export const PATCH = route(async (req) => {
  const me = await requireBusiness(req);
  await rateLimit('write', me.userId);
  const input = await parseJson(req, businessDetailsSchema);
  assertOwnMedia(input.photos);

  const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (input.description !== undefined) update.description = input.description || null;
  if (input.priceRange !== undefined) update.price_range = input.priceRange;
  if (input.openingHours !== undefined) update.opening_hours = input.openingHours;
  if (input.amenities !== undefined) update.amenities = [...new Set(input.amenities)];
  if (input.whatsapp !== undefined) update.whatsapp = input.whatsapp || null;
  if (input.photos !== undefined) update.photos = input.photos;
  // Only agencies run trips to destinations; other types can't set it.
  if (input.destinations !== undefined && me.businessType === 'agency') {
    const seen = new Set<string>();
    update.destinations = input.destinations.filter((d) => !seen.has(d.toLowerCase()) && seen.add(d.toLowerCase()));
  }

  must(await db().from('business_profiles').update(update).eq('user_id', me.userId));
  return ok({ user: await loadClientUser(me.userId) });
});

/** The owner's editable profile content. */
export const GET = route(async (req) => {
  const me = await requireBusiness(req);
  const row = must(
    await db().from('business_profiles').select('description, price_range, opening_hours, amenities, whatsapp, photos, destinations').eq('user_id', me.userId).single(),
  ) as { description: string | null; price_range: number | null; opening_hours: object; amenities: string[]; whatsapp: string | null; photos: unknown[]; destinations: string[] };
  return ok({
    details: {
      description: row.description ?? '',
      priceRange: row.price_range,
      openingHours: row.opening_hours,
      amenities: row.amenities,
      whatsapp: row.whatsapp ?? '',
      photos: row.photos,
      destinations: row.destinations,
    },
  });
});
