import { NextResponse } from 'next/server';
import { db, must } from '@/lib/server/db';
import { route } from '@/lib/server/http';
import { audit, clearAuthCookies, currentUser, deviceIdFrom } from '@/lib/server/auth';

/** Removes every account saved on this device (identified by its httpOnly device cookie). */
export const POST = route(async (req) => {
  const deviceId = deviceIdFrom(req);
  if (deviceId) {
    must(await db().from('device_sessions').delete().eq('device_id', deviceId));
    await audit('auth.logout_all_device', { userId: currentUser(req)?.userId ?? null, req });
  }
  const res = NextResponse.json({ success: true });
  clearAuthCookies(res);
  return res;
});
