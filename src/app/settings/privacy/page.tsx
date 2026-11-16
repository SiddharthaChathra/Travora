'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import ToggleSwitch from '@/components/shared/ToggleSwitch';
import AccountBadge from '@/components/account/AccountBadge';
import { useAuth } from '@/context/AuthContext';
import { ACCOUNT_KINDS, accountKindOf } from '@/lib/account-types';
import styles from './privacy.module.css';

export default function AccountPrivacyPage() {
  const router = useRouter();
  const { user, setPrivacy } = useAuth();
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  if (!user) return null;
  const kind = accountKindOf(user);
  const locked = !ACCOUNT_KINDS[kind].canBePrivate;
  const lockReason =
    user.role === 'business'
      ? 'Business accounts are always public so travellers can find you.'
      : 'Creator accounts are always public so your vlogs can be discovered. Switch to a Personal account to go private.';

  async function toggle(next: boolean) {
    setSaving(true);
    setStatus(null);
    const result = await setPrivacy(next);
    setSaving(false);
    setStatus(
      result.success
        ? { ok: true, text: next ? 'Your account is now private.' : 'Your account is now public.' }
        : { ok: false, text: result.error ?? 'Could not update privacy.' },
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <button type="button" className={styles.back} onClick={() => router.push('/settings')} aria-label="Back to settings">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
            <polyline points="15 18 9 12 15 6" />
          </svg>
        </button>
        <div>
          <h2 className={styles.title}>Account privacy</h2>
          <p className={styles.subtitle}>Control who can see your posts, stories and trips</p>
        </div>
      </div>

      <div className={`${styles.card} ${locked ? styles.locked : ''}`}>
        <div className={styles.cardText}>
          <span className={styles.label}>
            Private account
            {locked && (
              <svg className={styles.lock} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                <rect x="4" y="11" width="16" height="10" rx="2" />
                <path d="M8 11V7a4 4 0 0 1 8 0v4" />
              </svg>
            )}
          </span>
          <span className={styles.help} id="privacy-help">
            {locked ? lockReason : 'Only followers you approve can see your posts, stories and followers list.'}
          </span>
        </div>
        <span title={locked ? lockReason : undefined} aria-describedby="privacy-help">
          <ToggleSwitch
            checked={user.isPrivate}
            onChange={toggle}
            disabled={locked || saving}
            label="Private account"
          />
        </span>
      </div>

      {locked && (
        <div className={styles.note}>
          <AccountBadge kind={kind} size="sm" verification={user.businessProfile?.verificationStatus} />
          {user.role === 'traveller' && (
            <Link href="/settings/account-type" className={styles.link}>
              Change account type
            </Link>
          )}
        </div>
      )}

      {status && (
        <p className={status.ok ? styles.ok : styles.error} role="status">
          {status.text}
        </p>
      )}

      <div className={styles.copy}>
        <p>When your account is public, anyone on Travora can see your profile and posts.</p>
        <p>
          When your account is private, only the followers you approve can see what you share. Your name, username,
          photo and account-type badge stay visible to everyone. Going private doesn’t remove existing followers.
        </p>
      </div>
    </div>
  );
}
