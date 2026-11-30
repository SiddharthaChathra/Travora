import 'server-only';
import { db, must } from './db';
import { badRequest, unauthorized } from './http';
import { loadClientUser } from './auth';
import type { AccountState, TransitionResult } from './account-type';

export async function loadAccountState(userId: string): Promise<AccountState> {
  const row = must(await db().from('users').select('role, traveller_type, is_private').eq('id', userId).maybeSingle()) as
    | { role: 'traveller' | 'business'; traveller_type: 'normal' | 'vlogger' | null; is_private: boolean }
    | null;
  if (!row) throw unauthorized();
  return { role: row.role, travellerType: row.traveller_type, isPrivate: row.is_private };
}

/** Persists an allowed transition and returns the updated client user. */
export async function applyTransition(userId: string, result: TransitionResult) {
  if (!result.ok) throw badRequest(result.reason);
  must(
    await db()
      .from('users')
      .update({ traveller_type: result.next.travellerType, is_private: result.next.isPrivate })
      .eq('id', userId),
  );
  if (result.approvePendingFollows) {
    must(await db().from('follows').update({ status: 'accepted' }).eq('following_id', userId).eq('status', 'pending'));
  }
  return loadClientUser(userId);
}
