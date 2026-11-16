import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { db, must } from '@/lib/server/db';
import { ApiError, clientIp, parseJson, route } from '@/lib/server/http';
import { rateLimit } from '@/lib/server/rate-limit';
import { audit, dummyPasswordHash, ensureDevice, loadClientUser, startSession } from '@/lib/server/auth';
import { loginSchema } from '@/lib/validations';

export const POST = route(async (req) => {
  const { identifier, password } = await parseJson(req, loginSchema);
  await rateLimit('login', clientIp(req));
  await rateLimit('login', `id:${identifier}`);

  // Separate equality filters: user input is never interpolated into a filter string.
  const column = identifier.includes('@') ? 'email' : 'username';
  const row = must(
    await db().from('users').select('id, username, role, password_hash').eq(column, identifier).maybeSingle(),
  ) as { id: string; username: string; role: 'traveller' | 'business'; password_hash: string } | null;

  const valid = await bcrypt.compare(password, row?.password_hash ?? (await dummyPasswordHash()));
  if (!row || !valid) {
    await audit('auth.login_failed', { userId: row?.id ?? null, req, metadata: { identifier } });
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Incorrect username/email or password.');
  }

  const user = await loadClientUser(row.id);
  if (!user) throw new Error('User vanished during login');

  const res = NextResponse.json({ success: true, user });
  const deviceId = ensureDevice(req, res);
  await startSession(res, deviceId, { id: row.id, username: row.username, role: row.role }, {
    userAgent: req.headers.get('user-agent'),
    ipAddress: clientIp(req),
  });
  await audit('auth.login', { userId: row.id, req });
  return res;
});
