import { clientIp, ok, parseJson, route } from '@/lib/server/http';
import { rateLimit } from '@/lib/server/rate-limit';
import { audit } from '@/lib/server/auth';
import { sendMail } from '@/lib/server/mailer';
import { findUserByIdentifier, issueResetCode, RESET_CODE_TTL_MS } from '@/lib/server/password-reset';
import { forgotPasswordSchema } from '@/lib/validations';

const GENERIC = 'If an account matches, we have sent a 6-digit code to its email address.';

export const POST = route(async (req) => {
  const { identifier } = await parseJson(req, forgotPasswordSchema);
  await rateLimit('passwordReset', clientIp(req));
  await rateLimit('passwordReset', `id:${identifier}`);

  const user = await findUserByIdentifier(identifier);
  // Same response whether or not the account exists (no user enumeration).
  if (!user) return ok({ message: GENERIC });

  const code = await issueResetCode(user.id);
  await sendMail({
    to: user.email,
    subject: 'Your Travora password reset code',
    text: `Hi @${user.username},\n\nYour Travora password reset code is ${code}. It expires in ${RESET_CODE_TTL_MS / 60000} minutes.\n\nIf you didn't ask for this, you can ignore this email — your password won't change.`,
  });
  await audit('auth.password_reset_requested', { userId: user.id, req });
  return ok({ message: GENERIC });
});
