import { z } from 'zod';
import { requireUser } from '@/lib/server/auth';
import { badRequest, forbidden, ok, parseJson, route, uuidParam } from '@/lib/server/http';
import { rateLimit } from '@/lib/server/rate-limit';
import { requireNotBlocked } from '@/lib/server/social';
import { audienceAllows, getPrefs } from '@/lib/server/settings';
import { requireLiveStory } from '@/lib/server/stories';
import { insertMessage, messagesToClient } from '@/lib/server/messages';
import { STORY_REACTIONS } from '@/lib/story-reactions';

type Ctx = { params: Promise<{ id: string }> };

const bodySchema = z.union([
  z.object({ text: z.string().trim().min(1, 'Write a reply.').max(1000) }),
  z.object({ reaction: z.enum(STORY_REACTIONS) }),
]);

/**
 * Reply to or react to a story you can see right now. It arrives in the owner's messages, linked to
 * the story, if their "story replies" setting allows you.
 */
export const POST = route<Ctx>(async (req, ctx) => {
  const me = requireUser(req);
  await rateLimit('message', me.userId);
  const id = await uuidParam(ctx.params, 'story id');
  const body = await parseJson(req, bodySchema);
  const story = await requireLiveStory(me.userId, id);
  if (story.user_id === me.userId) throw badRequest('You can’t reply to your own story.');
  await requireNotBlocked(me.userId, story.user_id);

  const { storyReplies } = await getPrefs(story.user_id);
  if (!(await audienceAllows(story.user_id, me.userId, storyReplies))) {
    throw forbidden(storyReplies === 'off' ? 'Replies are turned off for this story.' : 'Only people they follow can reply to their stories.');
  }

  const message =
    'reaction' in body
      ? await insertMessage(me.userId, story.user_id, body.reaction, 'story_reaction', story.id)
      : await insertMessage(me.userId, story.user_id, body.text, 'story_reply', story.id);
  const [client] = await messagesToClient([message], me.userId);
  return ok({ message: client }, { status: 201 });
});
