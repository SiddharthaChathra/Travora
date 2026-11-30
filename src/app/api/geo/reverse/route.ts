import { z } from 'zod';
import { ApiError, badRequest, clientIp, ok, route } from '@/lib/server/http';
import { rateLimit } from '@/lib/server/rate-limit';
import { reversePlace } from '@/lib/server/geocode';

const querySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lon: z.coerce.number().min(-180).max(180),
});

/** Address for a dropped map pin. */
export const GET = route(async (req) => {
  const parsed = querySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!parsed.success) throw badRequest('Invalid coordinates.');
  await rateLimit('geocode', clientIp(req));
  try {
    return ok({ place: await reversePlace(parsed.data.lat, parsed.data.lon) });
  } catch {
    throw new ApiError(503, 'GEOCODER_UNAVAILABLE', 'Could not look up that address. You can type it instead.');
  }
});
