import bcrypt from 'bcryptjs';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { deleteAccountData } from '@/lib/server/account';
import { audit, clearAuthCookies, requireUser } from '@/lib/server/auth';
import { db, must } from '@/lib/server/db';
import { ApiError, parseJson, route } from '@/lib/server/http';
import { rateLimit } from '@/lib/server/rate-limit';

const body = z.object({
  password: z.string().min(1, 'Enter your password.').max(128),
  confirm: z.literal('DELETE', { message: 'Type DELETE to confirm.' }),
});

/**
 * Permanently deletes your account and its data (see lib/server/account.ts). Requires your
 * password and the word DELETE, is rate-limited like login, and signs you out.
 */
export const DELETE = route(async (req) => {
  const me = requireUser(req);
  const input = await parseJson(req, body);
  await rateLimit('login', `delete:${me.userId}`);

  const row = must(await db().from('users').select('password_hash').eq('id', me.userId).maybeSingle()) as { password_hash: string } | null;
  if (!row) throw new ApiError(404, 'NOT_FOUND', 'Account not found.');
  if (!(await bcrypt.compare(input.password, row.password_hash))) {
    await audit('account.delete_failed', { userId: me.userId, req });
    throw new ApiError(401, 'WRONG_PASSWORD', 'That password is not correct.');
  }

  // Logged before the delete; the row keeps the action, the user link becomes null.
  await audit('account.deleted', { userId: me.userId, req });
  const files = await deleteAccountData(me.userId);
  const res = NextResponse.json({ success: true, filesRemoved: files });
  clearAuthCookies(res);
  return res;
});
