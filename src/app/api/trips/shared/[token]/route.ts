import { ok, route } from '@/lib/server/http';
import { sharedTrip, toSharedTrip } from '@/lib/server/trip/store';

type Ctx = { params: Promise<{ token: string }> };

/** A trip its owner chose to share by link. Read-only, no login needed, never listed anywhere. */
export const GET = route<Ctx>(async (_req, { params }) => {
  const { token } = await params;
  const res = ok({ trip: toSharedTrip(await sharedTrip(token)) });
  res.headers.set('Cache-Control', 'private, no-store');
  res.headers.set('X-Robots-Tag', 'noindex');
  return res;
});
