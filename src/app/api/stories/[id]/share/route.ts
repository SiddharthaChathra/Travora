import { z } from 'zod';
import { requireUser } from '@/lib/server/auth';
import { badRequest, forbidden, notFound, ok, parseJson, route, uuidParam } from '@/lib/server/http';
import { rateLimit } from '@/lib/server/rate-limit';
import { findUserByUsername } from '@/lib/server/social';
import { getPrefs } from '@/lib/server/settings';
import { requireLiveStory } from '@/lib/server/stories';
import { insertMessage, messagesToClient, requireCanMessage } from '@/lib/server/messages';
import { usernameSchema } from '@/lib/validations';

type Ctx = { params: Promise<{ id: string }> };

const bodySchema = z.object({
  receiverUsername: usernameSchema,
  text: z.string().trim().max(1000).optional(),
});

/**
 * Send a story you can see to someone in a message. The owner can turn this off; the receiver only
 * sees the story if they're allowed to (otherwise the message says it's unavailable).
 */
export const POST = route<Ctx>(async (req, ctx) => {
  const me = requireUser(req);
  await rateLimit('message', me.userId);
  const id = await uuidParam(ctx.params, 'story id');
  const { receiverUsername, text } = await parseJson(req, bodySchema);
  const story = await requireLiveStory(me.userId, id);

  if (story.user_id !== me.userId && !(await getPrefs(story.user_id)).allowStoryShares) {
    throw forbidden('This account doesn’t allow their stories to be shared.');
  }
  const receiver = await findUserByUsername(receiverUsername);
  if (!receiver) throw notFound('No account with that username.');
  if (receiver.id === me.userId) throw badRequest('You can’t send it to yourself.');
  await requireCanMessage(me.userId, receiver);

  const message = await insertMessage(me.userId, receiver.id, text || 'Shared a story', 'story_share', story.id);
  const [client] = await messagesToClient([message], me.userId);
  return ok({ message: client }, { status: 201 });
});
