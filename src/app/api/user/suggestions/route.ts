import { db, must } from '@/lib/server/db';
import { ok, route } from '@/lib/server/http';
import { currentUser } from '@/lib/server/auth';
import { loadAuthors } from '@/lib/server/social';

/**
 * Accounts to follow: creators and businesses first (always public), then
 * other public travellers. Excludes self, accounts already followed or
 * requested, and anyone blocked in either direction.
 */
export const GET = route(async (req) => {
  const meId = currentUser(req)?.userId ?? null;

  const exclude = new Set<string>(meId ? [meId] : []);
  if (meId) {
    const [following, blocked, blockedBy] = await Promise.all([
      db().from('follows').select('following_id').eq('follower_id', meId),
      db().from('blocks').select('blocked_id').eq('blocker_id', meId),
      db().from('blocks').select('blocker_id').eq('blocked_id', meId),
    ]);
    (must(following) as { following_id: string }[]).forEach((r) => exclude.add(r.following_id));
    (must(blocked) as { blocked_id: string }[]).forEach((r) => exclude.add(r.blocked_id));
    (must(blockedBy) as { blocker_id: string }[]).forEach((r) => exclude.add(r.blocker_id));
  }

  const candidates = must(
    await db()
      .from('users')
      .select('id, role, traveller_type')
      .eq('is_private', false)
      .order('created_at', { ascending: false })
      .limit(60),
  ) as { id: string; role: string; traveller_type: string | null }[];

  const rank = (u: { role: string; traveller_type: string | null }) => (u.role === 'business' || u.traveller_type === 'vlogger' ? 0 : 1);
  const picked = candidates.filter((u) => !exclude.has(u.id)).sort((a, b) => rank(a) - rank(b)).slice(0, 10);
  const authors = await loadAuthors(picked.map((u) => u.id));
  return ok({ suggestions: picked.flatMap((u) => authors.get(u.id) ?? []) });
});
