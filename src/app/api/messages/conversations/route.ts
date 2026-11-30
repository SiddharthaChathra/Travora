import { requireUser } from '@/lib/server/auth';
import { db, must } from '@/lib/server/db';
import { ok, route } from '@/lib/server/http';
import { loadAuthors } from '@/lib/server/social';

interface Row {
  sender_id: string;
  receiver_id: string;
  text: string;
  kind: string;
  is_read: boolean;
  created_at: string;
}

/**
 * Your inbox: one entry per person you've exchanged messages with, newest first, with the last
 * message and how many of theirs you haven't read. People on either side of a block are left out.
 */
/** Inbox preview line; story replies, reactions and shares say what they are. */
function preview(m: { text: string; kind: string }, fromMe: boolean) {
  if (m.kind === 'story_reaction') return fromMe ? `Reacted ${m.text} to their story` : `Reacted ${m.text} to your story`;
  if (m.kind === 'story_reply') return fromMe ? `Replied to their story: ${m.text}` : `Replied to your story: ${m.text}`;
  if (m.kind === 'story_share') return 'Sent a story';
  return m.text;
}

export const GET = route(async (req) => {
  const me = requireUser(req);
  const [sent, received, blocking, blockedBy] = await Promise.all([
    db().from('messages').select('sender_id, receiver_id, text, kind, is_read, created_at').eq('sender_id', me.userId).order('created_at', { ascending: false }).limit(500),
    db().from('messages').select('sender_id, receiver_id, text, kind, is_read, created_at').eq('receiver_id', me.userId).order('created_at', { ascending: false }).limit(500),
    db().from('blocks').select('blocked_id').eq('blocker_id', me.userId),
    db().from('blocks').select('blocker_id').eq('blocked_id', me.userId),
  ]);
  const blocked = new Set([
    ...((must(blocking) ?? []) as { blocked_id: string }[]).map((b) => b.blocked_id),
    ...((must(blockedBy) ?? []) as { blocker_id: string }[]).map((b) => b.blocker_id),
  ]);

  const byPartner = new Map<string, { last: Row; unread: number }>();
  for (const m of [...(must(sent) as Row[]), ...(must(received) as Row[])]) {
    const partner = m.sender_id === me.userId ? m.receiver_id : m.sender_id;
    if (blocked.has(partner)) continue;
    const entry = byPartner.get(partner) ?? { last: m, unread: 0 };
    if (m.created_at > entry.last.created_at) entry.last = m;
    if (m.receiver_id === me.userId && !m.is_read) entry.unread++;
    byPartner.set(partner, entry);
  }

  const authors = await loadAuthors([...byPartner.keys()]);
  const conversations = [...byPartner.entries()]
    .filter(([id]) => authors.has(id))
    .sort((a, b) => b[1].last.created_at.localeCompare(a[1].last.created_at))
    .slice(0, 100)
    .map(([id, { last, unread }]) => {
      const a = authors.get(id)!;
      return {
        user: { username: a.username, name: a.name, avatar: a.avatar },
        lastMessage: { text: preview(last, last.sender_id === me.userId), fromMe: last.sender_id === me.userId, createdAt: last.created_at },
        unread,
      };
    });
  return ok({ conversations, unreadTotal: conversations.reduce((n, c) => n + c.unread, 0) });
});
