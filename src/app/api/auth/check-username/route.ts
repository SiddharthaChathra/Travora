import { db, must } from '@/lib/server/db';
import { clientIp, ok, route } from '@/lib/server/http';
import { rateLimit } from '@/lib/server/rate-limit';
import { usernameSchema } from '@/lib/validations';

/**
 * Live "username available?" check for the signup wizard. Usernames are public
 * on profiles anyway (accepted risk SEC-20); rate-limited against scraping.
 */
export const GET = route(async (req) => {
  await rateLimit('usernameCheck', clientIp(req));
  const parsed = usernameSchema.safeParse(req.nextUrl.searchParams.get('username') ?? '');
  if (!parsed.success) return ok({ available: false, reason: parsed.error.issues[0].message });
  const taken = must(await db().from('users').select('id').eq('username', parsed.data).maybeSingle());
  return ok({ available: !taken, reason: taken ? 'That username is taken.' : null });
});
