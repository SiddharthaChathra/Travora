import 'server-only';
import { db, must } from './db';
import { notFound } from './http';
import { relationship } from './social';
import { canViewContent } from './privacy';
import { onList } from './settings';

export interface DbStory {
  id: string;
  user_id: string;
  media_url: string;
  media_type: 'image' | 'video';
  caption: string | null;
  created_at: string;
  expires_at: string;
  audience: 'everyone' | 'close_friends';
}

const COLS = 'id, user_id, media_url, media_type, caption, created_at, expires_at, audience';

/**
 * Can this person see this story? Same rules as the tray, minus "you follow them" and the 24 hours
 * (highlights and shared stories are seen from profiles and messages): not blocked, allowed by the
 * owner's privacy, not on the owner's "hide story from" list, and on their close friends list for
 * close-friends stories.
 */
export async function canSeeStory(viewerId: string | null, story: DbStory): Promise<boolean> {
  if (viewerId === story.user_id) return true;
  if (!viewerId) return false;
  const owner = must(await db().from('users').select('id, is_private').eq('id', story.user_id).maybeSingle()) as { id: string; is_private: boolean } | null;
  if (!owner) return false;
  const rel = await relationship(viewerId, owner.id);
  if (!canViewContent(viewerId, { id: owner.id, isPrivate: owner.is_private }, rel)) return false;
  if (await onList(owner.id, 'hide_story', viewerId)) return false;
  if (story.audience === 'close_friends' && !(await onList(owner.id, 'close_friend', viewerId))) return false;
  return true;
}

/** A story that's live in the viewer's tray right now (for replies, reactions and sharing). */
export async function requireLiveStory(viewerId: string, storyId: string): Promise<DbStory> {
  const story = must(await db().from('stories').select(COLS).eq('id', storyId).maybeSingle()) as DbStory | null;
  if (!story || new Date(story.expires_at).getTime() <= Date.now() || !(await canSeeStory(viewerId, story))) throw notFound('Story not found.');
  return story;
}

export async function loadStories(ids: string[]): Promise<Map<string, DbStory>> {
  if (ids.length === 0) return new Map();
  const rows = must(await db().from('stories').select(COLS).in('id', [...new Set(ids)])) as DbStory[];
  return new Map(rows.map((s) => [s.id, s]));
}

export const storyToClient = (s: DbStory) => ({
  id: s.id,
  mediaUrl: s.media_url,
  mediaType: s.media_type,
  caption: s.caption,
  createdAt: s.created_at,
  closeFriends: s.audience === 'close_friends',
});
