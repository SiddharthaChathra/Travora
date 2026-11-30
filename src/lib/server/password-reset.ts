import 'server-only';
import { db, must } from './db';
import { badRequest } from './http';
import { randomCode, safeEqual, sha256 } from './tokens';

export const RESET_CODE_TTL_MS = 15 * 60 * 1000;
export const MAX_RESET_ATTEMPTS = 5;

const INVALID = 'That code is invalid or has expired. Request a new one.';

const codeHash = (userId: string, code: string) => sha256(`${userId}:${code}`);

export async function findUserByIdentifier(identifier: string) {
  const column = identifier.includes('@') ? 'email' : 'username';
  return must(
    await db().from('users').select('id, email, username').eq(column, identifier).maybeSingle(),
  ) as { id: string; email: string; username: string } | null;
}

/** Replaces any outstanding code for the user and returns the new plaintext code (to be emailed, never returned to the client). */
export async function issueResetCode(userId: string): Promise<string> {
  const code = randomCode();
  must(await db().from('password_resets').delete().eq('user_id', userId));
  must(
    await db().from('password_resets').insert({
      user_id: userId,
      code_hash: codeHash(userId, code),
      expires_at: new Date(Date.now() + RESET_CODE_TTL_MS).toISOString(),
    }),
  );
  return code;
}

/**
 * Checks a code without consuming it. Each wrong guess counts towards the
 * attempt limit; after MAX_RESET_ATTEMPTS the code is destroyed.
 * Returns the reset row id on success, otherwise throws a generic error.
 */
export async function checkResetCode(userId: string, code: string): Promise<string> {
  const row = must(
    await db().from('password_resets').select('id, code_hash, attempts, expires_at').eq('user_id', userId).maybeSingle(),
  ) as { id: string; code_hash: string; attempts: number; expires_at: string } | null;

  if (!row || new Date(row.expires_at) < new Date() || row.attempts >= MAX_RESET_ATTEMPTS) {
    if (row) must(await db().from('password_resets').delete().eq('id', row.id));
    throw badRequest(INVALID);
  }
  if (!safeEqual(row.code_hash, codeHash(userId, code))) {
    must(await db().from('password_resets').update({ attempts: row.attempts + 1 }).eq('id', row.id));
    throw badRequest(INVALID);
  }
  return row.id;
}
