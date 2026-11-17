'use client';

import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import styles from './VerificationCard.module.css';

const date = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : null;

/** Business verification status, shown at the top of the business dashboard. */
export default function VerificationCard() {
  const { user } = useAuth();
  const bp = user?.businessProfile;
  if (!user || user.role !== 'business' || !bp) return null;
  const status = bp.verificationStatus ?? 'unverified';

  if (status === 'verified') {
    return (
      <section className={`${styles.card} ${styles.verified}`} aria-label="Verification status">
        <span className={styles.icon} aria-hidden="true">✓</span>
        <div className={styles.body}>
          <h3>Verified business</h3>
          <p>
            Travellers see the verified badge on your profile{bp.reviewedAt ? ` (since ${date(bp.reviewedAt)})` : ''}. Changing your
            name, registration, GSTIN or location sends your profile for a quick re-check.
          </p>
        </div>
        <Link href="/venture/verification" className={styles.secondary}>
          Business details
        </Link>
      </section>
    );
  }

  if (status === 'rejected') {
    return (
      <section className={`${styles.card} ${styles.rejected}`} aria-label="Verification status" role="alert">
        <span className={styles.icon} aria-hidden="true">!</span>
        <div className={styles.body}>
          <h3>We couldn’t verify your business yet</h3>
          {bp.reviewNote && (
            <p className={styles.note}>
              <strong>Reviewer’s note:</strong> {bp.reviewNote}
            </p>
          )}
          <p>Fix the details and resubmit. Your profile stays visible meanwhile, without the verified badge.</p>
        </div>
        <Link href="/venture/verification" className={styles.primary}>
          Fix and resubmit
        </Link>
      </section>
    );
  }

  return (
    <section className={`${styles.card} ${styles.pending}`} aria-label="Verification status">
      <span className={styles.icon} aria-hidden="true">⏳</span>
      <div className={styles.body}>
        <h3>Verification pending</h3>
        <p>
          A Travora reviewer is checking your registration, GSTIN and location{bp.submittedAt ? ` (submitted ${date(bp.submittedAt)})` : ''}.
          You’ll get a notification when it’s done. You can use the dashboard in the meantime.
        </p>
      </div>
      <Link href="/venture/verification" className={styles.secondary}>
        Review details
      </Link>
    </section>
  );
}
