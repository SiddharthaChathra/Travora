import { ok, parseJson, route } from '@/lib/server/http';
import { audit, requireUser } from '@/lib/server/auth';
import { changeTravellerType } from '@/lib/server/account-type';
import { applyTransition, loadAccountState } from '@/lib/server/account-store';
import { updateAccountTypeSchema } from '@/lib/validations';

/** Switch between Normal and Vlogger (Creator). */
export const PUT = route(async (req) => {
  const me = requireUser(req);
  const { travellerType, isPrivate } = await parseJson(req, updateAccountTypeSchema);
  const current = await loadAccountState(me.userId);
  const user = await applyTransition(me.userId, changeTravellerType(current, travellerType, { isPrivate }));
  await audit('account.type_changed', { userId: me.userId, req, metadata: { travellerType } });
  return ok({ user });
});
