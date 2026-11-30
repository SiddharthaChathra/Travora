import { requireUser } from '@/lib/server/auth';
import { db, must } from '@/lib/server/db';
import { ok, route } from '@/lib/server/http';

/** Your stories, including expired ones (only you can see this), newest first. */
export const GET = route(async (req) => {
  const me = requireUser(req);
  const rows = must(
    await db()
      .from('stories')
      .select('id, media_url, media_type, caption, created_at, expires_at, audience')
      .eq('user_id', me.userId)
      .order('created_at', { ascending: false })
      .limit(200),
  ) as { id: string; media_url: string; media_type: 'image' | 'video'; caption: string | null; created_at: string; expires_at: string; audience: string }[];
  const now = Date.now();
  return ok({
    stories: rows.map((s) => ({
      id: s.id,
      mediaUrl: s.media_url,
      mediaType: s.media_type,
      caption: s.caption,
      createdAt: s.created_at,
      active: new Date(s.expires_at).getTime() > now,
      closeFriends: s.audience === 'close_friends',
    })),
  });
});
