'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/lib/api-client';
import { useDialog } from '@/components/business/useDialog';
import ui from '@/app/venture/ui.module.css';
import styles from '../privacy/privacy.module.css';

/**
 * Account centre: only controls that really work. Password changes use the emailed-code reset;
 * "sign out everywhere" ends every session; deletion removes the account and its data for good.
 */
export default function AccountCenterPage() {
  const router = useRouter();
  const { user, logoutAll } = useAuth();
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [password, setPassword] = useState('');
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const logoutRef = useDialog(confirmLogout);
  const deleteRef = useDialog(deleting);

  if (!user) return null;

  async function deleteAccount(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (typed !== 'DELETE') return setError('Type DELETE in capital letters to confirm.');
    setBusy(true);
    const r = await apiFetch('/api/user/account', { method: 'DELETE', json: { password, confirm: typed } });
    setBusy(false);
    if (!r.ok) return setError(r.data.message ?? 'Couldn’t delete your account. Please try again.');
    // Cookies are cleared by the server; a full reload (not router.push) resets all signed-in state.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = '/';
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
          <h2 className={styles.title}>Account</h2>
          <p className={styles.subtitle}>Signed in as @{user.username} · {user.email}</p>
        </div>
      </div>

      <div className={styles.card}>
        <div className={styles.cardText}>
          <span className={styles.label}>Password</span>
          <span className={styles.help}>To change your password, sign out and use “Forgot password?” on the login screen. We email you a code that works for 15 minutes.</span>
        </div>
      </div>

      <div className={styles.card}>
        <div className={styles.cardText}>
          <span className={styles.label}>Sign out everywhere</span>
          <span className={styles.help}>Ends your session on every phone and computer, including this one. Use it if you think someone else has access.</span>
        </div>
        <button type="button" className={ui.secondary} onClick={() => setConfirmLogout(true)}>Sign out everywhere</button>
      </div>

      <div className={styles.card}>
        <div className={styles.cardText}>
          <span className={styles.label}>Your data</span>
          <span className={styles.help}>
            Edit your details in <Link className={styles.link} href="/settings/profile">Edit profile</Link>, choose who sees your content in{' '}
            <Link className={styles.link} href="/settings/privacy">Account privacy</Link>, and manage <Link className={styles.link} href="/settings/blocked">Blocked accounts</Link>.
            Trips are private unless you share them.
          </span>
        </div>
      </div>

      <div className={styles.card}>
        <div className={styles.cardText}>
          <span className={styles.label}>Delete account</span>
          <span className={styles.help}>
            Permanently deletes your profile, posts, photos and videos, stories, comments, likes, follows, messages, trips, enquiries and reviews
            {user.role === 'business' ? ', and your business profile, offers, packages and analytics' : ''}. This can’t be undone.
          </span>
        </div>
        <button type="button" className={ui.danger} onClick={() => setDeleting(true)}>Delete account…</button>
      </div>

      <dialog ref={logoutRef} className={ui.dialog} onClose={() => setConfirmLogout(false)} aria-labelledby="logout-h">
        <div className={ui.dialogBody}>
          <h2 id="logout-h" className={ui.dialogTitle}>Sign out everywhere?</h2>
          <p className={ui.text}>You’ll need to log in again on every device.</p>
          <div className={ui.actions}>
            <button type="button" className={ui.primary} onClick={async () => { await logoutAll(); router.push('/'); }}>Sign out everywhere</button>
            <button type="button" className={ui.secondary} onClick={() => setConfirmLogout(false)}>Cancel</button>
          </div>
        </div>
      </dialog>

      <dialog ref={deleteRef} className={ui.dialog} onClose={() => setDeleting(false)} aria-labelledby="delete-h">
        <form className={ui.dialogBody} onSubmit={deleteAccount}>
          <h2 id="delete-h" className={ui.dialogTitle}>Delete @{user.username} for good?</h2>
          <p className={ui.text}>Everything listed is deleted straight away and can’t be recovered.</p>
          <label className={ui.field}>
            Your password
            <input className={ui.input} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </label>
          <label className={ui.field}>
            Type DELETE to confirm
            <input className={ui.input} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="characters" />
          </label>
          {error && <p className={ui.error} role="alert">{error}</p>}
          <div className={ui.actions}>
            <button type="submit" className={ui.danger} disabled={busy || !password || typed !== 'DELETE'}>
              {busy ? 'Deleting…' : 'Delete my account'}
            </button>
            <button type="button" className={ui.secondary} onClick={() => setDeleting(false)} disabled={busy}>Cancel</button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
