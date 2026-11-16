import { ok, parseJson, route } from '@/lib/server/http';
import { audit, requireUser } from '@/lib/server/auth';
import { changePrivacy } from '@/lib/server/account-type';
import { applyTransition, loadAccountState } from '@/lib/server/account-store';
import { privacySchema } from '@/lib/validations';

/** Toggle private/public (normal travellers only). */
export const PUT = route(async (req) => {
  const me = requireUser(req);
  const { isPrivate } = await parseJson(req, privacySchema);
  const current = await loadAccountState(me.userId);
  const user = await applyTransition(me.userId, changePrivacy(current, isPrivate));
  await audit('account.privacy_changed', { userId: me.userId, req, metadata: { isPrivate } });
  return ok({ user });
});
