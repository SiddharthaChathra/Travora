import 'server-only';
import type { NextRequest, NextResponse } from 'next/server';
import { clientIp } from './http';
import { clearAuthCookies, loadClientUser, savedAccounts, startSession, type ClientUser } from './auth';

/**
 * After the active account leaves this device, activate the most recently used
 * remaining (non-expired) account, or clear the auth cookies if none is left.
 */
export async function activateNextAccount(
  req: NextRequest,
  res: NextResponse,
  deviceId: string,
): Promise<ClientUser | null> {
  const remaining = (await savedAccounts(deviceId)).filter((a) => !a.sessionExpired);
  const next = remaining[0];
  if (!next) {
    clearAuthCookies(res);
    return null;
  }
  const user = await loadClientUser(next.userId);
  if (!user) {
    clearAuthCookies(res);
    return null;
  }
  await startSession(res, deviceId, { id: user.id, username: user.username, role: user.role }, {
    userAgent: req.headers.get('user-agent'),
    ipAddress: clientIp(req),
  });
  return user;
}
