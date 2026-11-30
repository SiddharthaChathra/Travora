import { db, must } from '@/lib/server/db';
import { badRequest, notFound, ok, parseJson, route } from '@/lib/server/http';
import { requireUser } from '@/lib/server/auth';
import { rateLimit } from '@/lib/server/rate-limit';
import { findUserByUsername } from '@/lib/server/social';
import { insertMessage, messagesToClient, requireCanMessage, type DbMessage } from '@/lib/server/messages';
import { createMessageSchema, usernameSchema } from '@/lib/validations';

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

  return ok({ messages: await messagesToClient(messages, me.userId), with: { id: other.id, username: other.username } });
});

/** Send a message. The receiver's "who can message you" setting and blocks apply. */
export const POST = route(async (req) => {
  const me = requireUser(req);
  await rateLimit('message', me.userId);
  const { receiverUsername, text } = await parseJson(req, createMessageSchema);
  const receiver = await findUserByUsername(receiverUsername);
  if (!receiver) throw notFound('User not found.');
  if (receiver.id === me.userId) throw badRequest('You can’t message yourself.');
  await requireCanMessage(me.userId, receiver);

  const message = await insertMessage(me.userId, receiver.id, text);
  const [client] = await messagesToClient([message], me.userId);
  return ok({ message: client }, { status: 201 });
});
