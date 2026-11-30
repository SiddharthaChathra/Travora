import { db, must } from '@/lib/server/db';
import { uuidParam, ok, parseJson, route } from '@/lib/server/http';
import { currentUser, requireUser } from '@/lib/server/auth';
import { rateLimit } from '@/lib/server/rate-limit';
import { loadAuthors, notify, requireNotBlocked, requireVisiblePost } from '@/lib/server/social';
import { createCommentSchema } from '@/lib/validations';

type Ctx = { params: Promise<{ id: string }> };

export const GET = route<Ctx>(async (req, ctx) => {
  const id = await uuidParam(ctx.params, 'post id');
  await requireVisiblePost(id, currentUser(req)?.userId ?? null);
  const rows = must(
    await db().from('comments').select('id, author_id, text, created_at').eq('post_id', id).order('created_at').limit(200),
  ) as { id: string; author_id: string; text: string; created_at: string }[];
  const authors = await loadAuthors(rows.map((r) => r.author_id));
  return ok({
    comments: rows.map((r) => ({ id: r.id, text: r.text, createdAt: r.created_at, user: authors.get(r.author_id) ?? null })),
  });
});

export const POST = route<Ctx>(async (req, ctx) => {
  const user = requireUser(req);
  const id = await uuidParam(ctx.params, 'post id');
  await rateLimit('write', user.userId);
  const { text } = await parseJson(req, createCommentSchema);
  const post = await requireVisiblePost(id, user.userId);
  await requireNotBlocked(user.userId, post.author_id);

  const row = must(
    await db().from('comments').insert({ post_id: id, author_id: user.userId, text }).select('id, text, created_at').single(),
  ) as { id: string; text: string; created_at: string };
  await notify(post.author_id, user.userId, 'comment', id);

  const authors = await loadAuthors([user.userId]);
  return ok({ comment: { id: row.id, text: row.text, createdAt: row.created_at, user: authors.get(user.userId) ?? null } }, { status: 201 });
});
