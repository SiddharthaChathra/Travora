import { ok, route } from '@/lib/server/http';
import { deviceIdFrom, savedAccounts } from '@/lib/server/auth';

/** Accounts saved on *this* device only; the device is proven by its httpOnly secret cookie. */
export const GET = route(async (req) => {
  const deviceId = deviceIdFrom(req);
  return ok({ accounts: deviceId ? await savedAccounts(deviceId) : [] });
});
