import { db, must } from '@/lib/server/db';
import { ApiError, badRequest, ok, parseJson, route } from '@/lib/server/http';
import { audit, loadClientUser, requireUser } from '@/lib/server/auth';
import { rateLimit } from '@/lib/server/rate-limit';
import { isOwnMediaUrl } from '@/lib/server/storage';
import { profileUpdateSchema } from '@/lib/validations';

/**
 * Edit your profile: name, username, bio, website, country, photo, and the optional
 * birth year and gender (shown to nobody; used only in anonymous business totals).
 * Email changes need a verification step and aren't supported here yet.
 */
export const PATCH = route(async (req) => {
  const me = requireUser(req);
  await rateLimit('write', me.userId);
  const input = await parseJson(req, profileUpdateSchema);
  if (input.avatarUrl && !isOwnMediaUrl(input.avatarUrl)) throw badRequest('Please upload your photo through Travora.');

  const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (input.fullName !== undefined) update.full_name = input.fullName;
  if (input.bio !== undefined) update.bio = input.bio || null;
  if (input.websiteUrl !== undefined) update.website_url = input.websiteUrl ?? null;
  if (input.country !== undefined) update.country = input.country || null;
  if (input.avatarUrl !== undefined) update.avatar_url = input.avatarUrl;
  if (input.birthYear !== undefined) update.birth_year = input.birthYear;
  if (input.gender !== undefined) update.gender = input.gender;

  let usernameChanged = false;
  if (input.username !== undefined) {
    const current = must(await db().from('users').select('username').eq('id', me.userId).single()) as { username: string };
    if (current.username !== input.username) {
      const taken = must(await db().from('users').select('id').eq('username', input.username).maybeSingle());
      if (taken) throw new ApiError(409, 'ALREADY_EXISTS', 'That username is taken. Please choose another.', { username: ['Already in use.'] });
      update.username = input.username;
      usernameChanged = true;
    }
  }

  const { error } = await db().from('users').update(update).eq('id', me.userId);
  if (error) {
    if (error.code === '23505') throw new ApiError(409, 'ALREADY_EXISTS', 'That username is taken. Please choose another.', { username: ['Already in use.'] });
    throw error;
  }
  if (usernameChanged) await audit('account.username_changed', { userId: me.userId, req, metadata: { to: input.username } });
  return ok({ user: await loadClientUser(me.userId) });
});
