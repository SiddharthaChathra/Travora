import { db, must } from '@/lib/server/db';
import { badRequest, notFound, ok, parseJson, route } from '@/lib/server/http';
import { requireUser } from '@/lib/server/auth';
import { rateLimit } from '@/lib/server/rate-limit';
import { findUserByUsername, notify, requireNotBlocked } from '@/lib/server/social';
import { createMessageSchema, usernameSchema } from '@/lib/validations';

interface DbMessage {
  id: string;
  sender_id: string;
  receiver_id: string;
  text: string;
  is_read: boolean;
  created_at: string;
}

const toClient = (m: DbMessage) => ({
  id: m.id,
  text: m.text,
  senderId: m.sender_id,
  receiverId: m.receiver_id,
  isRead: m.is_read,
  createdAt: m.created_at,
});

/** Conversation between the current user and ?with=<username>, oldest first. */
export const GET = route(async (req) => {
  const me = requireUser(req);
  const parsed = usernameSchema.safeParse(req.nextUrl.searchParams.get('with') ?? '');
  if (!parsed.success) throw badRequest('Pass ?with=<username>.');
  const other = await findUserByUsername(parsed.data);
  if (!other) throw notFound('User not found.');

  const [sent, received] = await Promise.all([
    db().from('messages').select('*').eq('sender_id', me.userId).eq('receiver_id', other.id).order('created_at', { ascending: false }).limit(200),
    db().from('messages').select('*').eq('sender_id', other.id).eq('receiver_id', me.userId).order('created_at', { ascending: false }).limit(200),
  ]);
  const messages = [...(must(sent) as DbMessage[]), ...(must(received) as DbMessage[])]
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .slice(-200);

  // Opening the conversation marks incoming messages as read.
  must(await db().from('messages').update({ is_read: true }).eq('sender_id', other.id).eq('receiver_id', me.userId).eq('is_read', false));

  return ok({ messages: messages.map(toClient), with: { id: other.id, username: other.username } });
});

export const POST = route(async (req) => {
  const me = requireUser(req);
  await rateLimit('message', me.userId);
  const { receiverUsername, text } = await parseJson(req, createMessageSchema);
  const receiver = await findUserByUsername(receiverUsername);
  if (!receiver) throw notFound('User not found.');
  if (receiver.id === me.userId) throw badRequest('You can’t message yourself.');
  await requireNotBlocked(me.userId, receiver.id);

  const message = must(
    await db().from('messages').insert({ sender_id: me.userId, receiver_id: receiver.id, text }).select('*').single(),
  ) as DbMessage;
  await notify(receiver.id, me.userId, 'message');
  return ok({ message: toClient(message) }, { status: 201 });
});
