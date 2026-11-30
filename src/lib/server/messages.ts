import 'server-only';
import { db, must } from './db';
import { forbidden } from './http';
import { notify, requireNotBlocked } from './social';
import { audienceAllows, getPrefs } from './settings';
import { canSeeStory, loadStories } from './stories';

export type MessageKind = 'text' | 'story_reply' | 'story_reaction' | 'story_share';

export interface DbMessage {
  id: string;
  sender_id: string;
  receiver_id: string;
  text: string;
  is_read: boolean;
  created_at: string;
  kind: MessageKind;
  story_id: string | null;
}

/**
 * Checks the receiver's "who can message you" setting: with "only people I follow", strangers can't
 * start a conversation, but anyone the receiver has written to can reply.
 */
export async function requireCanMessage(senderId: string, receiver: { id: string; username: string }) {
  await requireNotBlocked(senderId, receiver.id);
  const { messagesFrom } = await getPrefs(receiver.id);
  if (messagesFrom === 'following' && !(await audienceAllows(receiver.id, senderId, 'following'))) {
    const wroteFirst = must(await db().from('messages').select('id').eq('sender_id', receiver.id).eq('receiver_id', senderId).limit(1)) as unknown[];
    if (wroteFirst.length === 0) throw forbidden(`@${receiver.username} only gets messages from people they follow.`);
  }
}

export async function insertMessage(senderId: string, receiverId: string, text: string, kind: MessageKind = 'text', storyId: string | null = null) {
  const message = must(
    await db().from('messages').insert({ sender_id: senderId, receiver_id: receiverId, text, kind, story_id: storyId }).select('*').single(),
  ) as DbMessage;
  await notify(receiverId, senderId, 'message');
  return message;
}

/**
 * Messages for the client. Story messages carry a preview of the story, but only when the reader is
 * allowed to see it; otherwise (deleted, private, close friends, hidden) it says it's unavailable.
 */
export async function messagesToClient(messages: DbMessage[], readerId: string) {
  const stories = await loadStories(messages.map((m) => m.story_id).filter((x): x is string => !!x));
  const owners = new Map<string, string>();
  if (stories.size) {
    const rows = must(await db().from('users').select('id, username').in('id', [...new Set([...stories.values()].map((s) => s.user_id))])) as { id: string; username: string }[];
    for (const r of rows) owners.set(r.id, r.username);
  }
  const visible = new Map<string, boolean>();
  for (const s of stories.values()) visible.set(s.id, await canSeeStory(readerId, s));

  return messages.map((m) => {
    const s = m.story_id ? stories.get(m.story_id) : undefined;
    return {
      id: m.id,
      text: m.text,
      kind: m.kind ?? 'text',
      senderId: m.sender_id,
      receiverId: m.receiver_id,
      isRead: m.is_read,
      createdAt: m.created_at,
      story:
        m.kind && m.kind !== 'text'
          ? s && visible.get(s.id)
            ? { available: true as const, id: s.id, mediaUrl: s.media_url, mediaType: s.media_type, owner: owners.get(s.user_id) ?? '' }
            : { available: false as const }
          : null,
    };
  });
}
