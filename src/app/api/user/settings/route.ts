import { requireUser } from '@/lib/server/auth';
import { ok, parseJson, route } from '@/lib/server/http';
import { rateLimit } from '@/lib/server/rate-limit';
import { getPrefs, savePrefs } from '@/lib/server/settings';
import { prefsPatchSchema } from '@/lib/settings-prefs';

/** Your settings (defaults filled in). */
export const GET = route(async (req) => {
  const me = requireUser(req);
  return ok({ prefs: await getPrefs(me.userId) });
});

/** Change some settings: send only the keys you're changing. */
export const PATCH = route(async (req) => {
  const me = requireUser(req);
  await rateLimit('write', me.userId);
  const patch = await parseJson(req, prefsPatchSchema);
  return ok({ prefs: await savePrefs(me.userId, patch) });
});
