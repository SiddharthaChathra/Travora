'use client';

import { useEffect, useRef, useState } from 'react';
import AccountBadge from './AccountBadge';
import { useAuth } from '@/context/AuthContext';
import { ACCOUNT_KINDS, accountKindOf } from '@/lib/account-types';
import styles from './AccountTypeSettings.module.css';

type Pending = null | 'to-creator' | 'to-personal';

/** Settings card: Personal ↔ Creator switching with the confirmations from the account model. */
export default function AccountTypeSettings() {
  const { user, updateTravellerType } = useAuth();
  const [pending, setPending] = useState<Pending>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (pending && !dialog.open) dialog.showModal();
    if (!pending && dialog.open) dialog.close();
  }, [pending]);

  if (!user) return null;
  const kind = accountKindOf(user);

  if (user.role === 'business') {
    return (
      <section className={styles.card} aria-labelledby="account-type-heading">
        <h3 id="account-type-heading" className={styles.heading}>Account type</h3>
        <div className={styles.row}>
          <AccountBadge kind={kind} size="md" verification={user.businessProfile?.verificationStatus} />
        </div>
        <p className={styles.text}>
          {ACCOUNT_KINDS[kind].label}. Business accounts are always public so travellers can find you, read reviews and get in touch.
        </p>
      </section>
    );
  }

  async function apply(type: 'normal' | 'vlogger', isPrivate?: boolean) {
    setBusy(true);
    const result = await updateTravellerType(type, isPrivate === undefined ? {} : { isPrivate });
    setBusy(false);
    setPending(null);
    setStatus(
      result.success
        ? { ok: true, text: type === 'vlogger' ? 'You’re now a Creator. Your profile is public.' : `You’re now on a Personal account (${isPrivate ? 'private' : 'public'}).` }
        : { ok: false, text: result.error ?? 'Could not change your account type.' },
    );
  }

  const option = (type: 'normal' | 'vlogger') => {
    const selected = kind === type;
    return (
      <button
        type="button"
        className={`${styles.option} ${selected ? styles.optionOn : ''}`}
        aria-pressed={selected}
        disabled={busy}
        onClick={() => {
          setStatus(null);
          if (!selected) setPending(type === 'vlogger' ? 'to-creator' : 'to-personal');
        }}
      >
        <span className={styles.optionTop}>
          <span className={styles.optionTitle}>{ACCOUNT_KINDS[type].label}</span>
          {selected && <span className={styles.current}>Current</span>}
        </span>
        <span className={styles.optionText}>{ACCOUNT_KINDS[type].description}</span>
        <span className={styles.preview}>
          Profile badge <AccountBadge kind={type} size="sm" />
        </span>
      </button>
    );
  };

  return (
    <section className={styles.card} aria-labelledby="account-type-heading">
      <h3 id="account-type-heading" className={styles.heading}>Account type</h3>
      <div className={styles.options}>
        {option('normal')}
        {option('vlogger')}
      </div>
      {status && (
        <p className={status.ok ? styles.ok : styles.error} role="status">
          {status.text}
        </p>
      )}

      <dialog ref={dialogRef} className={styles.dialog} onClose={() => setPending(null)} aria-labelledby="account-type-dialog-title">
        {pending === 'to-creator' && (
          <div className={styles.dialogBody}>
            <h4 id="account-type-dialog-title">Switch to a Creator account?</h4>
            <ul>
              <li>Creator accounts are public so your vlogs can be discovered.</li>
              <li>Your existing followers stay, and pending follow requests are approved automatically.</li>
              <li>You can switch back to Personal any time.</li>
            </ul>
            <div className={styles.dialogActions}>
              <button type="button" className={styles.secondary} onClick={() => setPending(null)} disabled={busy}>
                Cancel
              </button>
              <button type="button" className={styles.primary} onClick={() => apply('vlogger')} disabled={busy}>
                {busy ? 'Switching…' : 'Switch to Creator'}
              </button>
            </div>
          </div>
        )}
        {pending === 'to-personal' && (
          <div className={styles.dialogBody}>
            <h4 id="account-type-dialog-title">Switch to a Personal account</h4>
            <p>Keep your profile public, or make it private so only people you approve can see your posts?</p>
            <div className={styles.dialogActions}>
              <button type="button" className={styles.secondary} onClick={() => setPending(null)} disabled={busy}>
                Cancel
              </button>
              <button type="button" className={styles.secondary} onClick={() => apply('normal', false)} disabled={busy}>
                Keep public
              </button>
              <button type="button" className={styles.primary} onClick={() => apply('normal', true)} disabled={busy}>
                Go private
              </button>
            </div>
          </div>
        )}
      </dialog>
    </section>
  );
}
