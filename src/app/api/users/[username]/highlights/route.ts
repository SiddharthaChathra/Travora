import { currentUser } from '@/lib/server/auth';
import { db, must } from '@/lib/server/db';
import { badRequest, notFound, ok, route } from '@/lib/server/http';
import { findUserByUsername } from '@/lib/server/social';
import { canSeeStory, loadStories, storyToClient } from '@/lib/server/stories';
import { usernameSchema } from '@/lib/validations';

type Ctx = { params: Promise<{ username: string }> };

/**
 * Story highlights on a profile. Each story is checked for the viewer, so close-friends stories and
 * stories hidden from them are left out; a highlight with nothing left isn't shown.
 */
export const GET = route<Ctx>(async (req, ctx) => {
  const parsed = usernameSchema.safeParse((await ctx.params).username);
  if (!parsed.success) throw badRequest('Invalid username.');
  const owner = await findUserByUsername(parsed.data);
  if (!owner) throw notFound('User not found.');
  const viewerId = currentUser(req)?.userId ?? null;

  const highlights = must(await db().from('story_highlights').select('id, title, created_at').eq('user_id', owner.id).order('created_at').limit(50)) as {
    id: string;
    title: string;
    created_at: string;
  }[];
  if (highlights.length === 0) return ok({ highlights: [] });
  const items = must(
    await db().from('story_highlight_items').select('highlight_id, story_id, added_at').in('highlight_id', highlights.map((h) => h.id)).order('added_at'),
  ) as { highlight_id: string; story_id: string }[];
  const stories = await loadStories(items.map((i) => i.story_id));
  const visible = new Map<string, boolean>();
  for (const s of stories.values()) visible.set(s.id, await canSeeStory(viewerId, s));

  return ok({
    highlights: highlights
      .map((h) => ({
        id: h.id,
        title: h.title,
        stories: items
          .filter((i) => i.highlight_id === h.id && visible.get(i.story_id))
          .map((i) => storyToClient(stories.get(i.story_id)!)),
      }))
      .filter((h) => h.stories.length > 0 || viewerId === owner.id),
  });
});
