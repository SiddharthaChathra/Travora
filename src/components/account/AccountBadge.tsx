import { ACCOUNT_KINDS, type AccountKind } from '@/lib/account-types';
import styles from './AccountBadge.module.css';

const ICONS: Record<AccountKind, React.ReactNode> = {
  normal: <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0" />,
  vlogger: <path d="M4 7h11v10H4zM15 10l5-3v10l-5-3" />,
  agency: <path d="M3 12l18-8-8 18-2-8-8-2Z" />,
  hotel: <path d="M3 20V8l9-4 9 4v12M8 20v-5h8v5M9 10h.01M15 10h.01" />,
  restaurant: <path d="M7 3v8a2 2 0 0 0 2 2v8M5 3v6M9 3v6M17 21V3c-2 0-3 3-3 7h3" />,
};

interface AccountBadgeProps {
  kind: AccountKind;
  /** Show "Verified" or "Verification pending" for businesses. */
  verification?: 'unverified' | 'pending' | 'verified' | 'rejected';
  size?: 'sm' | 'md';
}

/** Account-type badge shown on every profile (Traveller, Creator, Agency, Stay, Food). */
export default function AccountBadge({ kind, verification, size = 'sm' }: AccountBadgeProps) {
  const info = ACCOUNT_KINDS[kind];
  return (
    <span className={`${styles.badge} ${styles[kind]} ${styles[size]}`} title={info.label}>
      <svg viewBox="0 0 24 24" aria-hidden="true" className={styles.icon}>
        {ICONS[kind]}
      </svg>
      {info.badge}
      {verification === 'verified' && <span className={styles.verified} aria-label="Verified">✓</span>}
      {verification === 'pending' && <span className={styles.pending}>· Verification pending</span>}
    </span>
  );
}
