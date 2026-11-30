import { NextResponse } from 'next/server';
import { db, must } from '@/lib/server/db';
import { jsonWithCookies, route } from '@/lib/server/http';
import { audit, clearAuthCookies, currentUser, deviceIdFrom, savedAccounts } from '@/lib/server/auth';
import { activateNextAccount } from '@/lib/server/session-switch';

/** Logs the active account out of this device and switches to the next saved account, if any. */
export const POST = route(async (req) => {
  const deviceId = deviceIdFrom(req);
  const claims = currentUser(req);
  const res = NextResponse.json({ success: true });

  if (!deviceId) {
    clearAuthCookies(res);
    return res;
  }

  if (claims) {
    must(await db().from('device_sessions').delete().eq('device_id', deviceId).eq('user_id', claims.userId));
    await audit('auth.logout', { userId: claims.userId, req });
  } else {
    // Access token expired: log out whichever session is active on this device.
    must(await db().from('device_sessions').delete().eq('device_id', deviceId).eq('is_active', true));
  }

  const nextUser = await activateNextAccount(req, res, deviceId);
  const accounts = await savedAccounts(deviceId);
  return jsonWithCookies({ success: true, user: nextUser, accounts }, res);
});
