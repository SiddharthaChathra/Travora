/**
 * Business verification lifecycle (pure rules, shared by the API and tests).
 *
 *   signup ──► pending ──approve──► verified ──revoke──► rejected
 *                 │                    │
 *                 └──reject──► rejected ◄┘
 *   rejected/unverified ──business resubmits──► pending
 *   verified ──business edits identity details──► pending (re-review)
 */

export type VerificationStatus = 'unverified' | 'pending' | 'verified' | 'rejected';
export type ReviewDecision = 'approve' | 'reject' | 'revoke';

export const REVIEW_NOTE_MIN = 10;
export const REVIEW_NOTE_MAX = 500;

export type ReviewOutcome =
  | { ok: true; status: VerificationStatus; note: string | null }
  | { ok: false; error: string };

export function reviewOutcome(current: VerificationStatus, decision: ReviewDecision, note?: string | null): ReviewOutcome {
  const reason = note?.trim() ?? '';
  if (decision === 'approve') {
    if (current !== 'pending') return { ok: false, error: 'Only pending businesses can be approved.' };
    return { ok: true, status: 'verified', note: reason || null };
  }
  if (decision === 'reject' && current !== 'pending') return { ok: false, error: 'Only pending businesses can be rejected.' };
  if (decision === 'revoke' && current !== 'verified') return { ok: false, error: 'Only verified businesses can be revoked.' };
  if (reason.length < REVIEW_NOTE_MIN) {
    return { ok: false, error: `Tell the business what to fix (at least ${REVIEW_NOTE_MIN} characters).` };
  }
  if (reason.length > REVIEW_NOTE_MAX) return { ok: false, error: `Keep the reason under ${REVIEW_NOTE_MAX} characters.` };
  return { ok: true, status: 'rejected', note: reason };
}

/** Fields a reviewer checked. Changing any of them on a verified business needs a new review. */
export const IDENTITY_FIELDS = ['business_name', 'business_type', 'registration_number', 'gst_number', 'address', 'latitude', 'longitude'] as const;

/** Status after the business edits its details. */
export function statusAfterEdit(current: VerificationStatus, identityChanged: boolean): VerificationStatus {
  if (current === 'rejected' || current === 'unverified') return 'pending';
  if (current === 'verified' && identityChanged) return 'pending';
  return current;
}
