/**
 * Pure account-type transition rules (see docs/PRODUCT_UNDERSTANDING.md §5.1 and
 * the account model in the product spec).
 */

export interface AccountState {
  role: 'traveller' | 'business';
  travellerType: 'normal' | 'vlogger' | null;
  isPrivate: boolean;
}

export type TransitionResult =
  | { ok: true; next: AccountState; approvePendingFollows: boolean }
  | { ok: false; reason: string };

export function changeTravellerType(
  current: AccountState,
  to: 'normal' | 'vlogger',
  opts: { isPrivate?: boolean } = {},
): TransitionResult {
  if (current.role !== 'traveller') return { ok: false, reason: 'Business accounts can’t switch to a traveller type.' };

  if (to === 'vlogger') {
    // Creator accounts are always public; anyone waiting to follow is let in.
    return {
      ok: true,
      next: { role: 'traveller', travellerType: 'vlogger', isPrivate: false },
      approvePendingFollows: current.isPrivate,
    };
  }

  if (current.travellerType === 'vlogger' && opts.isPrivate === undefined) {
    return { ok: false, reason: 'Choose whether to keep your account public or make it private.' };
  }
  return {
    ok: true,
    next: { role: 'traveller', travellerType: 'normal', isPrivate: opts.isPrivate ?? current.isPrivate },
    approvePendingFollows: false,
  };
}

export function changePrivacy(current: AccountState, isPrivate: boolean): TransitionResult {
  if (current.role !== 'traveller' || current.travellerType !== 'normal') {
    return { ok: false, reason: 'Creator and business accounts are always public.' };
  }
  return {
    ok: true,
    next: { ...current, isPrivate },
    // Going public lets everyone who requested to follow in.
    approvePendingFollows: current.isPrivate && !isPrivate,
  };
}
