import { requireUser } from '@/lib/server/auth';
import { db, must } from '@/lib/server/db';
import { ok, route } from '@/lib/server/http';

/** Accounts you have blocked (only you can see this list). */
export const GET = route(async (req) => {
  const me = requireUser(req);
  const rows = must(
    await db()
      .from('blocks')
      .select('created_at, users!blocks_blocked_id_fkey(username, full_name, avatar_url)')
      .eq('blocker_id', me.userId)
      .order('created_at', { ascending: false })
      .limit(500),
  ) as unknown as { created_at: string; users: { username: string; full_name: string; avatar_url: string | null } | null }[];
  return ok({
    blocked: rows
      .filter((r) => r.users)
      .map((r) => ({ username: r.users!.username, fullName: r.users!.full_name, avatarUrl: r.users!.avatar_url, blockedAt: r.created_at })),
  });
});
