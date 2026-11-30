import 'server-only';
import { db, must } from './db';
import { readPrefs, prefsSchema, type Prefs, type PrefsPatch } from '@/lib/settings-prefs';

export type ListKind = 'mute_posts' | 'mute_stories' | 'restrict' | 'close_friend' | 'hide_story';
export const LIST_KINDS: readonly ListKind[] = ['mute_posts', 'mute_stories', 'restrict', 'close_friend', 'hide_story'];

export async function getPrefs(userId: string): Promise<Prefs> {
  const row = must(await db().from('user_settings').select('prefs').eq('user_id', userId).maybeSingle()) as { prefs: unknown } | null;
  return readPrefs(row?.prefs);
}

export async function getPrefsMany(userIds: string[]): Promise<Map<string, Prefs>> {
  const ids = [...new Set(userIds)];
  const out = new Map<string, Prefs>();
  if (ids.length === 0) return out;
  const rows = must(await db().from('user_settings').select('user_id, prefs').in('user_id', ids)) as { user_id: string; prefs: unknown }[];
  const byId = new Map(rows.map((r) => [r.user_id, r.prefs]));
  for (const id of ids) out.set(id, readPrefs(byId.get(id)));
  return out;
}

/** Merges a validated patch into the stored prefs and returns the result. */
export async function savePrefs(userId: string, patch: PrefsPatch): Promise<Prefs> {
  const current = await getPrefs(userId);
  const next = prefsSchema.parse({ ...current, ...patch });
  must(await db().from('user_settings').upsert({ user_id: userId, prefs: next, updated_at: new Date().toISOString() }));
  return next;
}

/** Is target on owner's list? */
export async function onList(ownerId: string, kind: ListKind, targetId: string): Promise<boolean> {
  const row = must(
    await db().from('user_lists').select('target_id').eq('owner_id', ownerId).eq('kind', kind).eq('target_id', targetId).maybeSingle(),
  );
  return row !== null;
}

/** Which of these lists target is on, for owner. */
export async function listsFor(ownerId: string, targetId: string): Promise<Set<ListKind>> {
  const rows = must(await db().from('user_lists').select('kind').eq('owner_id', ownerId).eq('target_id', targetId)) as { kind: ListKind }[];
  return new Set(rows.map((r) => r.kind));
}

/** Notification type → the switch in Settings → Notifications that controls it (null: always sent). */
const NOTIFY_SWITCH: Record<string, keyof Prefs['notify'] | null> = {
  follow: 'follows',
  follow_request: 'follows',
  follow_accepted: 'follows',
  like: 'likes',
  comment: 'comments',
  mention: 'mentions',
  message: 'messages',
  enquiry: 'business',
  enquiry_reply: 'business',
  review: 'business',
  review_reply: 'business',
};

/** Types a restricted account can't notify you about. */
const QUIET_WHEN_RESTRICTED = new Set(['comment', 'mention', 'message', 'like']);

/** Should this notification be created, given the recipient's settings? */
export async function wantsNotification(userId: string, actorId: string, type: string): Promise<boolean> {
  const key = NOTIFY_SWITCH[type];
  const [prefs, restricted] = await Promise.all([
    key ? getPrefs(userId) : Promise.resolve(null),
    QUIET_WHEN_RESTRICTED.has(type) ? onList(userId, 'restrict', actorId) : Promise.resolve(false),
  ]);
  if (restricted) return false;
  if (key && prefs && !prefs.notify[key]) return false;
  return true;
}

/**
 * Does `ownerId`'s audience setting let `actorId` in? 'followers' = actor follows owner;
 * 'following' = owner follows actor.
 */
export async function audienceAllows(ownerId: string, actorId: string, audience: 'everyone' | 'followers' | 'following' | 'off'): Promise<boolean> {
  if (ownerId === actorId || audience === 'everyone') return true;
  if (audience === 'off') return false;
  const [follower, following] = audience === 'followers' ? [actorId, ownerId] : [ownerId, actorId];
  const row = must(
    await db().from('follows').select('status').eq('follower_id', follower).eq('following_id', following).eq('status', 'accepted').maybeSingle(),
  );
  return row !== null;
}
