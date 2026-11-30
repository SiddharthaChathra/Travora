'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch } from '@/lib/api-client';
import ui from '@/app/venture/ui.module.css';
import styles from '../privacy/privacy.module.css';

interface Blocked {
  username: string;
  fullName: string;
  avatarUrl: string | null;
  blockedAt: string;
}

/** Accounts you've blocked, from the server. Unblocking takes effect immediately. */
export default function BlockedAccountsPage() {
  const router = useRouter();
  const [rows, setRows] = useState<Blocked[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [status, setStatus] = useState('');

  useEffect(() => {
    let cancelled = false;
    apiFetch<{ blocked: Blocked[] }>('/api/user/blocks').then((r) => {
      if (cancelled) return;
      if (r.ok) setRows(r.data.blocked);
      else setError(r.data.message ?? 'Couldn’t load your blocked accounts.');
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function unblock(username: string) {
    setBusy(username);
    setStatus('');
    const r = await apiFetch(`/api/users/${encodeURIComponent(username)}/block`, { method: 'DELETE' });
    setBusy(null);
    if (!r.ok) return setError(r.data.message ?? 'Couldn’t unblock. Please try again.');
    setRows((prev) => prev?.filter((b) => b.username !== username) ?? null);
    setStatus(`Unblocked @${username}. They can see your public content again; follows aren’t restored.`);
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
          <h2 className={styles.title}>Blocked accounts</h2>
          <p className={styles.subtitle}>People you’ve blocked can’t see your profile or contact you. They aren’t told.</p>
        </div>
      </div>

      {status && <p className={styles.ok} role="status">{status}</p>}
      {error && <p className={styles.error} role="alert">{error}</p>}

      {rows === null && !error ? (
        <p className={styles.help} role="status">Loading…</p>
      ) : rows && rows.length === 0 ? (
        <div className={styles.card}>
          <div className={styles.cardText}>
            <span className={styles.label}>You haven’t blocked anyone</span>
            <span className={styles.help}>To block someone, open their profile and choose More → Block.</span>
          </div>
        </div>
      ) : (
        <ul className={ui.list}>
          {rows?.map((b) => (
            <li key={b.username} className={styles.card} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <div className={styles.cardText} style={{ minWidth: 0 }}>
                <span className={styles.label}>{b.fullName}</span>
                <span className={styles.help}>@{b.username} · blocked {new Date(b.blockedAt).toLocaleDateString()}</span>
              </div>
              <button type="button" className={ui.secondary} onClick={() => unblock(b.username)} disabled={busy === b.username}>
                {busy === b.username ? 'Unblocking…' : 'Unblock'}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
