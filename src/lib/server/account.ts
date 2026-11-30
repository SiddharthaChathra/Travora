import 'server-only';
import { db, must } from './db';
import { MEDIA_BUCKET, PENDING_BUCKET } from './storage';

/** Every object in a bucket under `<userId>/` (paged; storage lists at most 1,000 at a time). */
async function listUserObjects(bucket: string, userId: string): Promise<string[]> {
  const paths: string[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await db().storage.from(bucket).list(userId, { limit: 1000, offset });
    if (error) throw error;
    paths.push(...(data ?? []).map((o) => `${userId}/${o.name}`));
    if (!data || data.length < 1000) return paths;
  }
}

/**
 * Permanently deletes an account and everything that belongs to it.
 *
 * 1. Uploaded files (published media and anything still in quarantine) are deleted from storage.
 * 2. The user row is deleted. Foreign keys cascade to profile, business profile, posts, comments,
 *    likes, saves, stories, follows, blocks, messages, notifications, sessions, enquiries, reviews,
 *    offerings, offers, analytics events, rankings and trips. Audit-log rows keep the action but
 *    lose the link to the person (ON DELETE SET NULL).
 * Returns how many files were removed.
 */
export async function deleteAccountData(userId: string): Promise<number> {
  let files = 0;
  for (const bucket of [MEDIA_BUCKET, PENDING_BUCKET]) {
    const paths = await listUserObjects(bucket, userId);
    for (let i = 0; i < paths.length; i += 100) {
      const { error } = await db().storage.from(bucket).remove(paths.slice(i, i + 100));
      if (error) throw error;
    }
    files += paths.length;
  }
  must(await db().from('users').delete().eq('id', userId));
  return files;
}
