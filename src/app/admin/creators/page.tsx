'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/lib/api-client';
import { REVIEW_NOTE_MIN } from '@/lib/verification';
import styles from '../verifications/admin.module.css';

type Status = 'pending' | 'verified' | 'rejected';

interface Creator {
  userId: string;
  username: string;
  name: string;
  accountCreatedAt: string | null;
  category: string;
  links: string[];
  about: string;
  status: Status;
  reviewNote: string | null;
  submittedAt: string;
  reviewedAt: string | null;
  followers: number;
  posts: number;
}

const CATEGORY: Record<string, string> = { vlogger: 'Travel vlogger', photographer: 'Travel photographer', guide: 'Local guide', writer: 'Travel writer' };
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—');
const TABS: [Status, string][] = [
  ['pending', 'Waiting for review'],
  ['verified', 'Verified'],
  ['rejected', 'Rejected'],
];

/** Staff queue for creator verification. */
export default function AdminCreatorsPage() {
  const { user, loading } = useAuth();
  const [tab, setTab] = useState<Status>('pending');
  const [items, setItems] = useState<Creator[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user?.isAdmin) return;
    let cancelled = false;
    apiFetch<{ creators: Creator[] }>(`/api/admin/creator-verifications?status=${tab}`).then((r) => {
      if (cancelled) return;
      if (r.ok) setItems(r.data.creators);
      else setError(r.status === 404 ? 'not-admin' : r.data.message || 'Could not load the review queue.');
    });
    return () => {
      cancelled = true;
    };
  }, [user?.isAdmin, tab]);

  if (loading) return <main className={styles.page}>Loading…</main>;
  if (!user || !user.isAdmin || error === 'not-admin') {
    return (
      <main className={styles.page}>
        <h1 className={styles.title}>Page not found</h1>
        <Link href="/">Back to Travora</Link>
      </main>
    );
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Creator verification</h1>
        <p className={styles.subtitle}>Open each link and check it belongs to this person and shows regular travel content.</p>
      </header>
      <div className={styles.tabs} role="tablist" aria-label="Review status">
        {TABS.map(([value, label]) => (
          <button
            key={value}
            role="tab"
            aria-selected={tab === value}
            className={`${styles.tab} ${tab === value ? styles.tabOn : ''}`}
            onClick={() => {
              if (value === tab) return;
              setItems(null);
              setError(null);
              setTab(value);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {!items && !error && <p className={styles.muted}>Loading…</p>}
      {items?.length === 0 && <p className={styles.muted}>{tab === 'pending' ? 'Nothing waiting. All caught up.' : 'No creators here yet.'}</p>}
      <div className={styles.list}>
        {items?.map((c) => (
          <CreatorCard key={c.userId} creator={c} onDone={() => setItems((cur) => cur?.filter((x) => x.userId !== c.userId) ?? null)} />
        ))}
      </div>
    </main>
  );
}

function CreatorCard({ creator: c, onDone }: { creator: Creator; onDone: () => void }) {
  const [note, setNote] = useState('');
  const [mode, setMode] = useState<null | 'reject' | 'revoke'>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function decide(decision: 'approve' | 'reject' | 'revoke') {
    setBusy(true);
    setMessage(null);
    const r = await apiFetch(`/api/admin/creator-verifications/${c.userId}`, { method: 'POST', json: { decision, note: note.trim() || undefined } });
    setBusy(false);
    if (!r.ok) return setMessage({ ok: false, text: r.data.message || 'Could not save the decision.' });
    setMessage({ ok: true, text: decision === 'approve' ? 'Approved. The creator has been notified.' : 'Done. The creator has been notified.' });
    setTimeout(onDone, 900);
  }

  return (
    <article className={styles.card} aria-labelledby={`cr-${c.userId}`}>
      <div className={styles.cardHead}>
        <div>
          <h2 id={`cr-${c.userId}`} className={styles.name}>{c.name}</h2>
          <p className={styles.muted}>
            <Link href={`/u/${c.username}`}>@{c.username}</Link> · {CATEGORY[c.category] ?? c.category}
          </p>
        </div>
      </div>
      <dl className={styles.facts}>
        <div>
          <dt>On Travora</dt>
          <dd>
            {c.followers} followers · {c.posts} posts · joined {when(c.accountCreatedAt)}
          </dd>
        </div>
        <div>
          <dt>Links</dt>
          <dd>
            {c.links.map((l) => (
              <div key={l}>
                <a href={l} target="_blank" rel="noreferrer nofollow">
                  {l.replace(/^https:\/\//, '')} ↗
                </a>
              </div>
            ))}
          </dd>
        </div>
        <div>
          <dt>About</dt>
          <dd>{c.about}</dd>
        </div>
        <div>
          <dt>{c.status === 'pending' ? 'Submitted' : 'Reviewed'}</dt>
          <dd>{when(c.status === 'pending' ? c.submittedAt : c.reviewedAt)}</dd>
        </div>
        {c.reviewNote && (
          <div>
            <dt>Review note</dt>
            <dd>{c.reviewNote}</dd>
          </div>
        )}
      </dl>
      {mode && (
        <label className={styles.noteField}>
          <span>{mode === 'reject' ? 'What should they change?' : 'Why are you revoking the badge?'} (the creator sees this)</span>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={500} />
        </label>
      )}
      {message && <p className={message.ok ? styles.good : styles.bad} role="status">{message.text}</p>}
      <div className={styles.actions}>
        {c.status === 'pending' && !mode && (
          <>
            <button type="button" className={styles.secondary} onClick={() => setMode('reject')} disabled={busy}>
              Reject…
            </button>
            <button type="button" className={styles.primary} onClick={() => decide('approve')} disabled={busy}>
              {busy ? 'Saving…' : 'Approve'}
            </button>
          </>
        )}
        {c.status === 'verified' && !mode && (
          <button type="button" className={styles.secondary} onClick={() => setMode('revoke')} disabled={busy}>
            Revoke badge…
          </button>
        )}
        {mode && (
          <>
            <button type="button" className={styles.secondary} onClick={() => { setMode(null); setNote(''); }} disabled={busy}>
              Cancel
            </button>
            <button type="button" className={styles.danger} onClick={() => decide(mode)} disabled={busy || note.trim().length < REVIEW_NOTE_MIN}>
              {busy ? 'Saving…' : mode === 'reject' ? 'Send back with note' : 'Revoke'}
            </button>
          </>
        )}
      </div>
    </article>
  );
}
