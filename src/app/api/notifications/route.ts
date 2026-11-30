import { db, must } from '@/lib/server/db';
import { ok, route } from '@/lib/server/http';
import { requireUser } from '@/lib/server/auth';
import { loadAuthors } from '@/lib/server/social';

const TEXT: Record<string, string> = {
  like: 'liked your post.',
  comment: 'commented on your post.',
  mention: 'mentioned you.',
  follow: 'started following you.',
  follow_request: 'requested to follow you.',
  follow_accepted: 'accepted your follow request.',
  message: 'sent you a message.',
  business_verified: 'verified your business. Your profile now shows the verified badge.',
  business_rejected: 'couldn’t verify your business yet. Open your dashboard to see what to fix.',
  creator_verified: 'verified your creator account. Your profile now shows the verified badge.',
  creator_rejected: 'couldn’t verify your creator account yet. Open Settings → Travora Verified to see why.',
  enquiry: 'sent you an enquiry.',
  enquiry_reply: 'replied to your enquiry.',
  review: 'reviewed your business.',
  review_reply: 'replied to your review.',
};

/** Review notices come from Travora, not from the individual reviewer’s account. */
const SYSTEM_TYPES = new Set(['business_verified', 'business_rejected', 'creator_verified', 'creator_rejected']);
const TRAVORA = { id: 'travora', username: 'travora', name: 'Travora', avatar: '/brand/icon-192.png', role: 'business' as const, travellerType: null, isVerified: true };

export const GET = route(async (req) => {
  const me = requireUser(req);
  const rows = must(
    await db()
      .from('notifications')
      .select('id, actor_id, type, post_id, is_read, created_at')
      .eq('user_id', me.userId)
      .order('created_at', { ascending: false })
      .limit(50),
  ) as { id: string; actor_id: string; type: string; post_id: string | null; is_read: boolean; created_at: string }[];

  const actors = await loadAuthors(rows.map((r) => r.actor_id));
  const notifications = rows.flatMap((r) => {
    const actor = SYSTEM_TYPES.has(r.type) ? TRAVORA : actors.get(r.actor_id);
    if (!actor) return [];
    return [{ id: r.id, type: r.type, text: TEXT[r.type] ?? '', postId: r.post_id, unread: !r.is_read, createdAt: r.created_at, actor }];
  });
  return ok({ notifications, unreadCount: notifications.filter((n) => n.unread).length });
});

/** Marks all of the current user's notifications as read. */
export const POST = route(async (req) => {
  const me = requireUser(req);
  must(await db().from('notifications').update({ is_read: true }).eq('user_id', me.userId).eq('is_read', false));
  return ok({});
});
