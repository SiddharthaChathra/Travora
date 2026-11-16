import { NextResponse } from 'next/server';
import { db, must } from '@/lib/server/db';
import { ApiError, jsonWithCookies, parseJson, route } from '@/lib/server/http';
import { audit, currentUser, deviceIdFrom, savedAccounts } from '@/lib/server/auth';
import { activateNextAccount } from '@/lib/server/session-switch';
import { switchAccountSchema } from '@/lib/validations';

/** Removes a saved account from this device; if it was active, switches to the next one. */
export const DELETE = route(async (req) => {
  const { targetUserId } = await parseJson(req, switchAccountSchema);
  const deviceId = deviceIdFrom(req);
  if (!deviceId) throw new ApiError(401, 'NO_DEVICE', 'No accounts are saved on this device.');

  const removed = must(
    await db().from('device_sessions').delete().eq('device_id', deviceId).eq('user_id', targetUserId).select('is_active'),
  ) as { is_active: boolean }[];
  if (removed.length === 0) throw new ApiError(404, 'ACCOUNT_NOT_SAVED', 'This account is not saved on this device.');
  await audit('auth.remove_saved_account', { userId: targetUserId, req });

  const wasActive = removed[0].is_active || currentUser(req)?.userId === targetUserId;
  const res = NextResponse.json({ success: true });
  const user = wasActive ? await activateNextAccount(req, res, deviceId) : undefined;
  return jsonWithCookies({ success: true, user, accounts: await savedAccounts(deviceId) }, res);
});
