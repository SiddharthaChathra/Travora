import { NextResponse } from 'next/server';
import { db, must } from '@/lib/server/db';
import { ApiError, clientIp, jsonWithCookies, parseJson, route } from '@/lib/server/http';
import { audit, deviceIdFrom, loadClientUser, savedAccounts, startSession } from '@/lib/server/auth';
import { switchAccountSchema } from '@/lib/validations';

/**
 * Switches the active account on this device. Allowed only if the target
 * account has a live session on the same device — proven by the httpOnly
 * device secret, which page JavaScript cannot read or forge.
 */
export const POST = route(async (req) => {
  const { targetUserId } = await parseJson(req, switchAccountSchema);
  const deviceId = deviceIdFrom(req);
  if (!deviceId) throw new ApiError(401, 'NO_DEVICE', 'Please log in to this account first.');

  const session = must(
    await db().from('device_sessions').select('expires_at').eq('device_id', deviceId).eq('user_id', targetUserId).maybeSingle(),
  ) as { expires_at: string } | null;
  if (!session) throw new ApiError(404, 'ACCOUNT_NOT_SAVED', 'This account is not saved on this device. Please log in first.');
  if (new Date(session.expires_at) < new Date()) {
    throw new ApiError(401, 'SESSION_EXPIRED', 'This account was signed out. Please log in again.');
  }

  const user = await loadClientUser(targetUserId);
  if (!user) throw new ApiError(404, 'ACCOUNT_NOT_SAVED', 'This account no longer exists.');

  const res = NextResponse.json({ success: true });
  await startSession(res, deviceId, { id: user.id, username: user.username, role: user.role }, {
    userAgent: req.headers.get('user-agent'),
    ipAddress: clientIp(req),
  });
  await audit('auth.switch_account', { userId: user.id, req });
  return jsonWithCookies({ success: true, user, accounts: await savedAccounts(deviceId) }, res);
});
