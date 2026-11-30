/**
 * Pure privacy rules. Every API that returns another user's content must go
 * through canViewContent so private accounts and blocks are enforced in one place.
 */

export interface Relationship {
  /** Viewer follows the owner and the request was accepted. */
  follows: boolean;
  /** Either side has blocked the other. */
  blocked: boolean;
}

export interface OwnerPrivacy {
  id: string;
  isPrivate: boolean;
}

export function canViewContent(viewerId: string | null, owner: OwnerPrivacy, rel: Relationship): boolean {
  if (viewerId === owner.id) return true;
  if (rel.blocked) return false;
  if (!owner.isPrivate) return true;
  return rel.follows;
}

/** Vloggers and businesses are always public; only normal travellers may go private. */
export function mayBePrivate(role: 'traveller' | 'business', travellerType: 'normal' | 'vlogger' | null): boolean {
  return role === 'traveller' && travellerType === 'normal';
}

/** A follow on a private account starts as a request; public accounts accept immediately. */
export function initialFollowStatus(target: { isPrivate: boolean }): 'pending' | 'accepted' {
  return target.isPrivate ? 'pending' : 'accepted';
}
