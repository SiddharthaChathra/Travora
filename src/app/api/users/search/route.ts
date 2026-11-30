import { currentUser } from '@/lib/server/auth';
import { db, must } from '@/lib/server/db';
import { clientIp, ok, route } from '@/lib/server/http';
import { rateLimit } from '@/lib/server/rate-limit';

/** ilike treats % and _ as wildcards and \ as escape; take them literally. */
const escapeLike = (v: string) => v.replace(/[\\%_]/g, (c) => `\\${c}`);

/**
 * Find people by the start of their username or name (?q=, 2–40 characters). Public account
 * details only. Anyone on either side of a block with the signed-in viewer is left out.
 */
export const GET = route(async (req) => {
  const q = (req.nextUrl.searchParams.get('q') ?? '').trim().replace(/^@/, '').slice(0, 40);
  if (q.length < 2) return ok({ people: [] });
  // Shares the account-lookup limit with the username check (60 a minute per address).
  await rateLimit('usernameCheck', clientIp(req));
  const me = currentUser(req);
  const pattern = `${escapeLike(q.toLowerCase())}%`;

  const [byUsername, byName] = await Promise.all([
    db().from('users').select('id, username, full_name, avatar_url, role, traveller_type').ilike('username', pattern).limit(10),
    db().from('users').select('id, username, full_name, avatar_url, role, traveller_type').ilike('full_name', pattern).limit(10),
  ]);
  type Row = { id: string; username: string; full_name: string; avatar_url: string | null; role: string; traveller_type: string | null };
  const seen = new Set<string>();
  let rows = [...(must(byUsername) as Row[]), ...(must(byName) as Row[])].filter((r) => !seen.has(r.id) && seen.add(r.id));

  if (me) {
    rows = rows.filter((r) => r.id !== me.userId);
    const ids = rows.map((r) => r.id);
    if (ids.length) {
      const [a, b] = await Promise.all([
        db().from('blocks').select('blocked_id').eq('blocker_id', me.userId).in('blocked_id', ids),
        db().from('blocks').select('blocker_id').eq('blocked_id', me.userId).in('blocker_id', ids),
      ]);
      const hidden = new Set([...(must(a) as { blocked_id: string }[]).map((x) => x.blocked_id), ...(must(b) as { blocker_id: string }[]).map((x) => x.blocker_id)]);
      rows = rows.filter((r) => !hidden.has(r.id));
    }
  }

  return ok({
    people: rows.slice(0, 8).map((r) => ({
      username: r.username,
      name: r.full_name,
      avatar: r.avatar_url,
      kind: r.role === 'business' ? 'Business' : r.traveller_type === 'vlogger' ? 'Creator' : 'Traveller',
    })),
  });
});
