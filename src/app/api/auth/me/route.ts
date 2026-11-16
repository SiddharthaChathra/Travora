import { ok, route, unauthorized } from '@/lib/server/http';
import { loadClientUser, requireUser } from '@/lib/server/auth';

export const GET = route(async (req) => {
  const claims = requireUser(req);
  const user = await loadClientUser(claims.userId);
  if (!user) throw unauthorized();
  return ok({ user });
});
