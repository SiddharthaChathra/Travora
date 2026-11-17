'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import AccountBadge from '@/components/account/AccountBadge';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/lib/api-client';
import { GSTIN_MESSAGES, GST_PORTAL_SEARCH_URL, type GstinProblem } from '@/lib/gstin';
import { REGISTRATION_LABEL, type BusinessKind } from '@/lib/account-types';
import { REVIEW_NOTE_MIN } from '@/lib/verification';
import styles from './admin.module.css';

const LocationPicker = dynamic(() => import('@/components/forms/LocationPicker'), { ssr: false });

type Status = 'pending' | 'verified' | 'rejected';

interface Business {
  userId: string;
  username: string;
  ownerName: string;
  email: string;
  accountCreatedAt: string | null;
  businessType: BusinessKind;
  businessName: string;
  registrationNumber: string;
  gstNumber: string | null;
  gstCheck: 'valid' | 'none' | GstinProblem;
  phone: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  websiteUrl: string | null;
  status: Status;
  submittedAt: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
}

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—');
const TABS: [Status, string][] = [
  ['pending', 'Waiting for review'],
  ['verified', 'Verified'],
  ['rejected', 'Rejected'],
];

export default function AdminVerificationsPage() {
  const { user, loading } = useAuth();
  const [tab, setTab] = useState<Status>('pending');
  const [items, setItems] = useState<Business[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user?.isAdmin) return;
    let cancelled = false;
    apiFetch<{ businesses: Business[] }>(`/api/admin/verifications?status=${tab}`).then((r) => {
      if (cancelled) return;
      if (r.ok) setItems(r.data.businesses);
      else setError(r.status === 404 ? 'not-admin' : r.data.message || 'Could not load the review queue.');
    });
    return () => {
      cancelled = true;
    };
  }, [user?.isAdmin, tab]);

  if (loading) return <main className={styles.page}>Loading…</main>;
  if (!user) {
    return (
      <main className={styles.page}>
        <h1 className={styles.title}>Log in to continue</h1>
        <p className={styles.subtitle}>Log in with your Travora staff account, then open this page again.</p>
        <Link href="/">Go to log in</Link>
      </main>
    );
  }
  if (!user.isAdmin || error === 'not-admin') {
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
        <h1 className={styles.title}>Business verification</h1>
        <p className={styles.subtitle}>Check each business’s registration, GSTIN, contact and location before approving.</p>
      </header>

      <div className={styles.tabs} role="tablist" aria-label="Review status">
        {TABS.map(([value, label]) => (
          <button key={value} role="tab" aria-selected={tab === value} className={`${styles.tab} ${tab === value ? styles.tabOn : ''}`} onClick={() => {
              if (value === tab) return;
              setItems(null);
              setError(null);
              setTab(value);
            }}>
            {label}
          </button>
        ))}
      </div>

      {error && <p className={styles.error} role="alert">{error}</p>}
      {!items && !error && <p className={styles.muted}>Loading…</p>}
      {items?.length === 0 && <p className={styles.muted}>{tab === 'pending' ? 'Nothing waiting. All caught up.' : 'No businesses here yet.'}</p>}

      <div className={styles.list}>
        {items?.map((b) => (
          <ReviewCard key={b.userId} business={b} onDone={() => setItems((cur) => cur?.filter((x) => x.userId !== b.userId) ?? null)} />
        ))}
      </div>
    </main>
  );
}

function ReviewCard({ business: b, onDone }: { business: Business; onDone: () => void }) {
  const [note, setNote] = useState('');
  const [mode, setMode] = useState<null | 'reject' | 'revoke'>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState(false);

  async function decide(decision: 'approve' | 'reject' | 'revoke') {
    setBusy(true);
    setMessage(null);
    const r = await apiFetch<{ status: Status }>(`/api/admin/verifications/${b.userId}`, {
      method: 'POST',
      json: { decision, note: note.trim() || undefined },
    });
    setBusy(false);
    if (!r.ok) {
      setMessage({ ok: false, text: r.data.message || 'Could not save the decision.' });
      return;
    }
    setMessage({ ok: true, text: decision === 'approve' ? 'Approved. The business has been notified.' : 'Sent back with your note.' });
    setTimeout(onDone, 900);
  }

  const gst =
    b.gstCheck === 'none'
      ? { cls: styles.muted, text: 'Not provided' }
      : b.gstCheck === 'valid'
        ? { cls: styles.good, text: 'Format and check digit OK' }
        : { cls: styles.bad, text: GSTIN_MESSAGES[b.gstCheck] };
  const hasPin = b.latitude !== null && b.longitude !== null;

  return (
    <article className={styles.card} aria-labelledby={`biz-${b.userId}`}>
      <div className={styles.cardHead}>
        <div>
          <h2 id={`biz-${b.userId}`} className={styles.name}>{b.businessName}</h2>
          <p className={styles.muted}>
            @{b.username} · {b.ownerName} · <a href={`mailto:${b.email}`}>{b.email}</a>
          </p>
        </div>
        <AccountBadge kind={b.businessType} size="sm" verification={b.status} />
      </div>

      <dl className={styles.facts}>
        <div>
          <dt>{REGISTRATION_LABEL[b.businessType]}</dt>
          <dd className={styles.mono}>{b.registrationNumber}</dd>
        </div>
        <div>
          <dt>GSTIN</dt>
          <dd>
            {b.gstNumber && <span className={styles.mono}>{b.gstNumber}</span>} <span className={gst.cls}>{gst.text}</span>
            {b.gstNumber && (
              <span className={styles.inlineActions}>
                <button
                  type="button"
                  className={styles.linkBtn}
                  onClick={() => {
                    void navigator.clipboard?.writeText(b.gstNumber!);
                    setCopied(true);
                  }}
                >
                  {copied ? 'Copied' : 'Copy'}
                </button>
                <a href={GST_PORTAL_SEARCH_URL} target="_blank" rel="noreferrer">
                  Check on the GST portal ↗
                </a>
              </span>
            )}
          </dd>
        </div>
        <div>
          <dt>Contact</dt>
          <dd>
            <a href={`tel:${b.phone.replace(/[^+0-9]/g, '')}`}>{b.phone}</a>
            {b.websiteUrl && (
              <>
                {' · '}
                <a href={b.websiteUrl} target="_blank" rel="noreferrer nofollow">
                  {b.websiteUrl.replace(/^https?:\/\//, '')}
                </a>
              </>
            )}
          </dd>
        </div>
        <div>
          <dt>Address</dt>
          <dd>{b.address}</dd>
        </div>
        <div>
          <dt>{b.status === 'pending' ? 'Submitted' : 'Reviewed'}</dt>
          <dd>{when(b.status === 'pending' ? b.submittedAt : b.reviewedAt)}</dd>
        </div>
        {b.reviewNote && (
          <div>
            <dt>Review note</dt>
            <dd>{b.reviewNote}</dd>
          </div>
        )}
      </dl>

      {hasPin ? (
        <div className={styles.map}>
          <LocationPicker readOnly latitude={b.latitude} longitude={b.longitude} onPick={() => {}} label={`Map showing ${b.businessName}`} />
          <a href={`https://www.openstreetmap.org/?mlat=${b.latitude}&mlon=${b.longitude}#map=18/${b.latitude}/${b.longitude}`} target="_blank" rel="noreferrer">
            Open in OpenStreetMap ↗
          </a>
        </div>
      ) : (
        <p className={styles.bad}>No map pin.</p>
      )}

      {mode && (
        <label className={styles.noteField}>
          <span>{mode === 'reject' ? 'What should they fix?' : 'Why are you revoking verification?'} (the business sees this)</span>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={500} placeholder="e.g. The FSSAI number doesn’t match the business name. Please upload the correct licence number." />
        </label>
      )}

      {message && <p className={message.ok ? styles.good : styles.bad} role="status">{message.text}</p>}

      <div className={styles.actions}>
        {b.status === 'pending' && !mode && (
          <>
            <button type="button" className={styles.secondary} onClick={() => setMode('reject')} disabled={busy}>
              Reject…
            </button>
            <button type="button" className={styles.primary} onClick={() => decide('approve')} disabled={busy}>
              {busy ? 'Saving…' : 'Approve'}
            </button>
          </>
        )}
        {b.status === 'verified' && !mode && (
          <button type="button" className={styles.secondary} onClick={() => setMode('revoke')} disabled={busy}>
            Revoke verification…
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
