import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/server/auth';
import { db, must } from '@/lib/server/db';
import { route } from '@/lib/server/http';
import { rateLimit } from '@/lib/server/rate-limit';
import { getPrefs } from '@/lib/server/settings';

type Named = { users: { username: string } | null };
const nameOf = (r: Named) => r.users?.username ?? '(deleted account)';

/**
 * A copy of your data as a JSON file: account, settings, posts, comments, stories, follows,
 * messages, trips, reviews, enquiries, likes and saves. Password hashes, sessions and other
 * people's private data are not included.
 */
export const GET = route(async (req) => {
  const me = requireUser(req);
  await rateLimit('upload', me.userId);
  const q = () => db();
  const [account, posts, comments, stories, following, followers, sent, received, trips, reviews, enquiries, saves, likes] = await Promise.all([
    q().from('users').select('username, email, full_name, phone, avatar_url, bio, website_url, country, role, traveller_type, is_private, is_verified, created_at').eq('id', me.userId).single(),
    q().from('posts').select('id, kind, caption, location, media, tags, likes_count, comments_count, created_at').eq('author_id', me.userId).order('created_at'),
    q().from('comments').select('id, post_id, text, created_at').eq('author_id', me.userId).order('created_at'),
    q().from('stories').select('id, media_url, media_type, caption, audience, created_at, expires_at').eq('user_id', me.userId).order('created_at'),
    q().from('follows').select('status, created_at, users!follows_following_id_fkey(username)').eq('follower_id', me.userId),
    q().from('follows').select('status, created_at, users!follows_follower_id_fkey(username)').eq('following_id', me.userId),
    q().from('messages').select('text, created_at, users!messages_receiver_id_fkey(username)').eq('sender_id', me.userId).order('created_at'),
    q().from('messages').select('text, created_at, users!messages_sender_id_fkey(username)').eq('receiver_id', me.userId).order('created_at'),
    q().from('trips').select('*').eq('owner_id', me.userId),
    q().from('reviews').select('*').eq('author_id', me.userId),
    q().from('enquiries').select('*').eq('traveller_id', me.userId),
    q().from('post_saves').select('post_id, created_at').eq('user_id', me.userId),
    q().from('post_likes').select('post_id, created_at').eq('user_id', me.userId),
  ]);
  type Follow = Named & { status: string; created_at: string };
  type Msg = Named & { text: string; created_at: string };
  const data = {
    exportedAt: new Date().toISOString(),
    account: must(account),
    settings: await getPrefs(me.userId),
    posts: must(posts),
    comments: must(comments),
    stories: must(stories),
    following: (must(following) as unknown as Follow[]).map((r) => ({ username: nameOf(r), status: r.status, since: r.created_at })),
    followers: (must(followers) as unknown as Follow[]).map((r) => ({ username: nameOf(r), status: r.status, since: r.created_at })),
    messagesSent: (must(sent) as unknown as Msg[]).map((r) => ({ to: nameOf(r), text: r.text, at: r.created_at })),
    messagesReceived: (must(received) as unknown as Msg[]).map((r) => ({ from: nameOf(r), text: r.text, at: r.created_at })),
    trips: must(trips),
    reviews: must(reviews),
    enquiries: must(enquiries),
    savedPosts: must(saves),
    likedPosts: must(likes),
  };
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'content-disposition': `attachment; filename="travora-data-${new Date().toISOString().slice(0, 10)}.json"`,
      'cache-control': 'no-store',
    },
  });
});
