import type { NextRequest } from 'next/server';
import { db, must } from '@/lib/server/db';
import { uuidParam, ok, route } from '@/lib/server/http';
import { requireUser } from '@/lib/server/auth';
import { rateLimit } from '@/lib/server/rate-limit';
import { requireVisiblePost } from '@/lib/server/social';

type Ctx = { params: Promise<{ id: string }> };

async function setSaved(req: NextRequest, ctx: Ctx, saved: boolean) {
  const user = requireUser(req);
  const id = await uuidParam(ctx.params, 'post id');
  await rateLimit('write', user.userId);
  await requireVisiblePost(id, user.userId);

  if (saved) {
    const { error } = await db().from('post_saves').insert({ post_id: id, user_id: user.userId });
    if (error && error.code !== '23505') throw error;
  } else {
    must(await db().from('post_saves').delete().eq('post_id', id).eq('user_id', user.userId));
  }
  return ok({ saved });
}

export const POST = route<Ctx>((req, ctx) => setSaved(req, ctx, true));
export const DELETE = route<Ctx>((req, ctx) => setSaved(req, ctx, false));
