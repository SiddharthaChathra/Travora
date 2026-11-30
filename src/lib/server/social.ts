import 'server-only';
import { db, must } from './db';
import { forbidden, notFound } from './http';
import { canViewContent } from './privacy';

export interface AuthorSummary {
  id: string;
  username: string;
  name: string;
  avatar: string | null;
  role: 'traveller' | 'business';
  travellerType: 'normal' | 'vlogger' | null;
  isVerified: boolean;
}

export interface DbPost {
  id: string;
  author_id: string;
  kind: 'post' | 'reel' | 'vlog';
  caption: string;
  location: string | null;
  media: { url: string; type: 'image' | 'video'; width?: number; height?: number }[];
  tags: string[];
  likes_count: number;
  comments_count: number;
  created_at: string;
}

export async function loadAuthors(ids: string[]): Promise<Map<string, AuthorSummary>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const rows = must(
    await db().from('users').select('id, username, full_name, avatar_url, role, traveller_type, is_verified').in('id', unique),
  ) as { id: string; username: string; full_name: string; avatar_url: string | null; role: 'traveller' | 'business'; traveller_type: 'normal' | 'vlogger' | null; is_verified: boolean }[];
  return new Map(
    rows.map((u) => [
      u.id,
      { id: u.id, username: u.username, name: u.full_name, avatar: u.avatar_url, role: u.role, travellerType: u.traveller_type, isVerified: u.is_verified },
    ]),
  );
}

/** Which of these posts the viewer has liked / saved. */
async function viewerFlags(viewerId: string | null, postIds: string[]) {
  if (!viewerId || postIds.length === 0) return { liked: new Set<string>(), saved: new Set<string>() };
  const [likes, saves] = await Promise.all([
    db().from('post_likes').select('post_id').eq('user_id', viewerId).in('post_id', postIds),
    db().from('post_saves').select('post_id').eq('user_id', viewerId).in('post_id', postIds),
  ]);
  return {
    liked: new Set((must(likes) as { post_id: string }[]).map((r) => r.post_id)),
    saved: new Set((must(saves) as { post_id: string }[]).map((r) => r.post_id)),
  };
}

export async function toClientPosts(posts: DbPost[], viewerId: string | null) {
  const [authors, flags] = await Promise.all([
    loadAuthors(posts.map((p) => p.author_id)),
    viewerFlags(viewerId, posts.map((p) => p.id)),
  ]);
  return posts.map((p) => ({
    id: p.id,
    kind: p.kind,
    user: authors.get(p.author_id) ?? null,
    caption: p.caption,
    location: p.location ?? '',
    media: p.media,
    images: p.media.filter((m) => m.type === 'image').map((m) => m.url),
    tags: p.tags,
    likes: p.likes_count,
    commentsCount: p.comments_count,
    likedByMe: flags.liked.has(p.id),
    savedByMe: flags.saved.has(p.id),
    createdAt: p.created_at,
  }));
}

export async function relationship(viewerId: string | null, ownerId: string) {
  if (!viewerId || viewerId === ownerId) return { follows: false, blocked: false };
  const [follow, blockedByViewer, blockedByOwner] = await Promise.all([
    db().from('follows').select('status').eq('follower_id', viewerId).eq('following_id', ownerId).maybeSingle(),
    db().from('blocks').select('blocker_id').eq('blocker_id', viewerId).eq('blocked_id', ownerId).maybeSingle(),
    db().from('blocks').select('blocker_id').eq('blocker_id', ownerId).eq('blocked_id', viewerId).maybeSingle(),
  ]);
  const f = must(follow) as { status: 'pending' | 'accepted' } | null;
  return {
    follows: f?.status === 'accepted',
    blocked: must(blockedByViewer) !== null || must(blockedByOwner) !== null,
  };
}

/**
 * Loads a post and enforces privacy for the viewer. Throws 404 for posts the
 * viewer may not see, so private content isn't even confirmed to exist.
 */
export async function requireVisiblePost(postId: string, viewerId: string | null): Promise<DbPost> {
  const post = must(await db().from('posts').select('*').eq('id', postId).maybeSingle()) as DbPost | null;
  if (!post) throw notFound('Post not found.');
  const owner = must(await db().from('users').select('id, is_private').eq('id', post.author_id).maybeSingle()) as
    | { id: string; is_private: boolean }
    | null;
  if (!owner) throw notFound('Post not found.');
  const rel = await relationship(viewerId, owner.id);
  if (!canViewContent(viewerId, { id: owner.id, isPrivate: owner.is_private }, rel)) throw notFound('Post not found.');
  return post;
}

export async function requireNotBlocked(a: string, b: string) {
  const rel = await relationship(a, b);
  if (rel.blocked) throw forbidden('You can’t interact with this account.');
}

export async function findUserByUsername(username: string) {
  return must(
    await db().from('users').select('id, username, role, traveller_type, is_private').eq('username', username.toLowerCase()).maybeSingle(),
  ) as { id: string; username: string; role: 'traveller' | 'business'; traveller_type: 'normal' | 'vlogger' | null; is_private: boolean } | null;
}

export async function notify(
  userId: string,
  actorId: string,
  type: 'like' | 'comment' | 'follow' | 'follow_request' | 'follow_accepted' | 'message' | 'business_verified' | 'business_rejected' | 'enquiry' | 'enquiry_reply' | 'review' | 'review_reply',
  postId?: string,
) {
  if (userId === actorId) return;
  const { error } = await db().from('notifications').insert({ user_id: userId, actor_id: actorId, type, post_id: postId ?? null });
  if (error) console.error('[notify] failed:', error);
}
