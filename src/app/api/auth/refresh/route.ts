import { NextResponse } from 'next/server';
import { ApiError, clientIp, route } from '@/lib/server/http';
import { rateLimit } from '@/lib/server/rate-limit';
import {
  COOKIE,
  audit,
  clearAuthCookies,
  deviceIdFrom,
  loadClientUser,
  rotateRefreshToken,
  setAuthCookies,
} from '@/lib/server/auth';

export const POST = route(async (req) => {
  await rateLimit('refresh', clientIp(req));
  const deviceId = deviceIdFrom(req);
  const refreshToken = req.cookies.get(COOKIE.refresh)?.value;
  if (!deviceId || !refreshToken) throw new ApiError(401, 'NO_SESSION', 'Please log in again.');

  const outcome = await rotateRefreshToken(deviceId, refreshToken);

  if (outcome.kind === 'invalid' || outcome.kind === 'reuse') {
    if (outcome.kind === 'reuse') {
      await audit('auth.refresh_token_reuse', { userId: outcome.userId, req });
    }
    const res = NextResponse.json(
      { success: false, error: 'SESSION_EXPIRED', message: 'Your session has ended. Please log in again.' },
      { status: 401 },
    );
    clearAuthCookies(res);
    return res;
  }

  const user = await loadClientUser(outcome.userId);
  if (!user) throw new ApiError(401, 'NO_SESSION', 'Please log in again.');

  const res = NextResponse.json({ success: true, user });
  // On the grace path another tab already rotated the cookie; only re-issue access.
  setAuthCookies(res, user, outcome.kind === 'rotated' ? outcome.refreshToken : undefined);
  return res;
});
