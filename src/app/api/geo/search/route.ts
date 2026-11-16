import { z } from 'zod';
import { ApiError, badRequest, clientIp, ok, route } from '@/lib/server/http';
import { rateLimit } from '@/lib/server/rate-limit';
import { searchPlaces } from '@/lib/server/geocode';

const querySchema = z.object({ q: z.string().trim().min(3, 'Type at least 3 characters.').max(200) });

/** Address search for the business location picker. */
export const GET = route(async (req) => {
  const parsed = querySchema.safeParse({ q: req.nextUrl.searchParams.get('q') ?? '' });
  if (!parsed.success) throw badRequest(parsed.error.issues[0].message);
  await rateLimit('geocode', clientIp(req));
  try {
    return ok({ places: await searchPlaces(parsed.data.q) });
  } catch {
    throw new ApiError(503, 'GEOCODER_UNAVAILABLE', 'Address search is busy right now. Drop the pin on the map instead.');
  }
});
