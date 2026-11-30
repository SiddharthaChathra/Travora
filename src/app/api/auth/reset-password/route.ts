import bcrypt from 'bcryptjs';
import { db, must } from '@/lib/server/db';
import { badRequest, clientIp, ok, parseJson, route } from '@/lib/server/http';
import { rateLimit } from '@/lib/server/rate-limit';
import { BCRYPT_COST, audit } from '@/lib/server/auth';
import { checkResetCode, findUserByIdentifier } from '@/lib/server/password-reset';
import { resetPasswordSchema } from '@/lib/validations';

export const POST = route(async (req) => {
  const { identifier, otp, newPassword } = await parseJson(req, resetPasswordSchema);
  await rateLimit('passwordReset', clientIp(req));
  const user = await findUserByIdentifier(identifier);
  if (!user) throw badRequest('That code is invalid or has expired. Request a new one.');

  const resetId = await checkResetCode(user.id, otp);
  const passwordHash = await bcrypt.hash(newPassword, BCRYPT_COST);

  must(await db().from('users').update({ password_hash: passwordHash }).eq('id', user.id));
  must(await db().from('password_resets').delete().eq('id', resetId));
  // A password reset signs the account out everywhere.
  must(await db().from('device_sessions').delete().eq('user_id', user.id));
  await audit('auth.password_reset', { userId: user.id, req });

  return ok({ message: 'Password updated. Please log in with your new password.' });
});
