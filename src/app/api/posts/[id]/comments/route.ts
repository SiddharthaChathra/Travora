import { db, must } from '@/lib/server/db';
import { forbidden, uuidParam, ok, parseJson, route } from '@/lib/server/http';
import { currentUser, requireUser } from '@/lib/server/auth';
import { rateLimit } from '@/lib/server/rate-limit';
import { loadAuthors, notify, notifyMentions, requireNotBlocked, requireVisiblePost } from '@/lib/server/social';
import { audienceAllows, getPrefs, onList } from '@/lib/server/settings';
import { BUILT_IN_HIDDEN_WORDS, containsHiddenWord } from '@/lib/settings-prefs';
import { createCommentSchema } from '@/lib/validations';

type Ctx = { params: Promise<{ id: string }> };

type Held = 'restricted' | 'hidden_word' | null;

/**
 * Comments on a post. Held-back comments are left out for everyone except: the commenter (always
 * sees their own), and the post owner for comments from accounts they restricted.
 */
export const GET = route<Ctx>(async (req, ctx) => {
  const id = await uuidParam(ctx.params, 'post id');
  const viewerId = currentUser(req)?.userId ?? null;
  const post = await requireVisiblePost(id, viewerId);
  const rows = must(
    await db().from('comments').select('id, author_id, text, created_at, held').eq('post_id', id).order('created_at').limit(200),
  ) as { id: string; author_id: string; text: string; created_at: string; held: Held }[];
  const visible = rows.filter((r) => !r.held || r.author_id === viewerId || (r.held === 'restricted' && viewerId === post.author_id));
  const authors = await loadAuthors(visible.map((r) => r.author_id));
  const prefs = viewerId === post.author_id ? null : await getPrefs(post.author_id);
  return ok({
    comments: visible.map((r) => ({
      id: r.id,
      text: r.text,
      createdAt: r.created_at,
      user: authors.get(r.author_id) ?? null,
      // Only the people who can see a held comment are told it's held.
      held: r.held,
    })),
    // Lets the app hide the comment box for people who can't comment.
    commentsOff: prefs?.commentsFrom === 'off',
  });
});

export const POST = route<Ctx>(async (req, ctx) => {
  const user = requireUser(req);
  const id = await uuidParam(ctx.params, 'post id');
  await rateLimit('write', user.userId);
  const { text } = await parseJson(req, createCommentSchema);
  const post = await requireVisiblePost(id, user.userId);
  await requireNotBlocked(user.userId, post.author_id);

  let held: Held = null;
  if (post.author_id !== user.userId) {
    const prefs = await getPrefs(post.author_id);
    if (!(await audienceAllows(post.author_id, user.userId, prefs.commentsFrom))) {
      throw forbidden(prefs.commentsFrom === 'off' ? 'Comments are turned off for this post.' : 'This account limits who can comment.');
    }
    const words = [...prefs.hiddenWords.custom, ...(prefs.hiddenWords.builtIn ? BUILT_IN_HIDDEN_WORDS : [])];
    if (await onList(post.author_id, 'restrict', user.userId)) held = 'restricted';
    else if (words.length && containsHiddenWord(text, words)) held = 'hidden_word';
  }

  const row = must(
    await db().from('comments').insert({ post_id: id, author_id: user.userId, text, held }).select('id, text, created_at').single(),
  ) as { id: string; text: string; created_at: string };
  if (!held) {
    await notify(post.author_id, user.userId, 'comment', id);
    await notifyMentions(text, user.userId, id);
  }

  const authors = await loadAuthors([user.userId]);
  return ok({ comment: { id: row.id, text: row.text, createdAt: row.created_at, user: authors.get(user.userId) ?? null, held } }, { status: 201 });
});
