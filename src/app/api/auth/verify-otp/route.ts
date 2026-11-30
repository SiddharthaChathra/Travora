import { badRequest, clientIp, ok, parseJson, route } from '@/lib/server/http';
import { rateLimit } from '@/lib/server/rate-limit';
import { checkResetCode, findUserByIdentifier } from '@/lib/server/password-reset';
import { verifyCodeSchema } from '@/lib/validations';

/** Step 2 of the reset flow: confirms the code is valid without consuming it. */
export const POST = route(async (req) => {
  const { identifier, otp } = await parseJson(req, verifyCodeSchema);
  await rateLimit('passwordReset', clientIp(req));
  const user = await findUserByIdentifier(identifier);
  if (!user) throw badRequest('That code is invalid or has expired. Request a new one.');
  await checkResetCode(user.id, otp);
  return ok({});
});
