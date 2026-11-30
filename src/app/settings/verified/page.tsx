'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api-client';
import { useAuth } from '@/context/AuthContext';
import { Loading, Note, SettingsShell, StatusLine } from '@/components/settings/kit';
import ui from '@/app/venture/ui.module.css';
import styles from '../privacy/privacy.module.css';

interface Request {
  category: string;
  links: string[];
  about: string;
  status: 'pending' | 'verified' | 'rejected' | 'unverified';
  reviewNote: string | null;
  submittedAt: string;
  reviewedAt: string | null;
}

const CATEGORIES: [string, string][] = [
  ['vlogger', 'Travel vlogger'],
  ['photographer', 'Travel photographer'],
  ['guide', 'Local guide'],
  ['writer', 'Travel writer or blogger'],
];

/** Creator verification: apply with links to your public work; Travora staff review it. */
export default function VerifiedPage() {
  const { user } = useAuth();
  const [data, setData] = useState<{ eligible: boolean; verified: boolean; request: Request | null } | null>(null);
  const [category, setCategory] = useState('vlogger');
  const [links, setLinks] = useState('');
  const [about, setAbout] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string }>({ ok: true, text: '' });
  const isBusiness = user?.role === 'business';

  useEffect(() => {
    if (isBusiness) return;
    let alive = true;
    apiFetch<{ eligible: boolean; verified: boolean; request: Request | null }>('/api/user/creator-verification').then((r) => {
      if (!alive) return;
      if (r.ok) {
        setData(r.data);
        if (r.data.request) {
          setCategory(r.data.request.category);
          setLinks(r.data.request.links.join('\n'));
          setAbout(r.data.request.about);
        }
      } else setStatus({ ok: false, text: r.data.message ?? 'Couldn’t load your verification status.' });
    });
    return () => {
      alive = false;
    };
  }, [isBusiness]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setStatus({ ok: true, text: '' });
    const r = await apiFetch<{ request: Request }>('/api/user/creator-verification', {
      method: 'POST',
      json: { category, links: links.split(/\s+/).map((l) => l.trim()).filter(Boolean), about },
    });
    setBusy(false);
    if (!r.ok) {
      const details = (r.data as { details?: Record<string, string[]> }).details;
      const first = details ? Object.values(details).flat()[0] : undefined;
      return setStatus({ ok: false, text: first ?? r.data.message ?? 'Couldn’t send your request.' });
    }
    setData((d) => (d ? { ...d, request: r.data.request } : d));
    setStatus({ ok: true, text: 'Request sent. We’ll notify you when it’s reviewed.' });
  }

  if (isBusiness) {
    return (
      <SettingsShell title="Travora Verified" subtitle="The verified badge">
        <Note>
          Businesses are verified from their registration details. Check or update them in your <Link href="/venture">business dashboard</Link>.
        </Note>
      </SettingsShell>
    );
  }

  const req = data?.request;
  const canApply = data && data.eligible && !data.verified && req?.status !== 'pending';

  return (
    <SettingsShell title="Travora Verified" subtitle="A verified badge for travel creators">
      {!data && status.ok && <Loading />}
      {data?.verified && (
        <div className={styles.card}>
          <div className={styles.cardText}>
            <span className={styles.label}>Your account is verified</span>
            <span className={styles.help}>Your profile and posts show the verified badge.</span>
          </div>
        </div>
      )}
      {data && !data.eligible && !data.verified && (
        <div className={styles.card}>
          <div className={styles.cardText}>
            <span className={styles.label}>For creator accounts</span>
            <span className={styles.help}>
              Verification is for creators who share travel content publicly. <Link href="/settings/account-type">Switch to a Creator account</Link> to apply.
            </span>
          </div>
        </div>
      )}
      {req?.status === 'pending' && (
        <div className={styles.card}>
          <div className={styles.cardText}>
            <span className={styles.label}>Waiting for review</span>
            <span className={styles.help}>Sent {new Date(req.submittedAt).toLocaleDateString()}. We’ll notify you when staff have looked at it.</span>
          </div>
        </div>
      )}
      {req?.status === 'rejected' && (
        <div className={styles.card}>
          <div className={styles.cardText}>
            <span className={styles.label}>Not approved yet</span>
            <span className={styles.help}>{req.reviewNote ? `Reviewer’s note: ${req.reviewNote}` : 'You can update your details and apply again.'}</span>
          </div>
        </div>
      )}
      {canApply && (
        <form onSubmit={submit} className={styles.card} style={{ display: 'grid', gap: 14 }}>
          <label className={ui.field}>
            What do you create?
            <select className={ui.select} value={category} onChange={(e) => setCategory(e.target.value)}>
              {CATEGORIES.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <label className={ui.field}>
            Links to your work
            <textarea className={ui.textarea} value={links} onChange={(e) => setLinks(e.target.value)} placeholder="https://youtube.com/@yourchannel" required />
            <small>One per line, up to 5: your channel, blog or other social profiles. They must be public.</small>
          </label>
          <label className={ui.field}>
            About you
            <textarea className={ui.textarea} value={about} onChange={(e) => setAbout(e.target.value)} maxLength={1000} required />
            <small>What you make, where you travel and who follows you (20–1000 characters).</small>
          </label>
          <button type="submit" className={ui.primary} disabled={busy}>
            {busy ? 'Sending…' : req?.status === 'rejected' ? 'Apply again' : 'Apply for verification'}
          </button>
        </form>
      )}
      <StatusLine ok={status.ok} text={status.text} />
      <Note>Staff check that the links are yours and show regular travel content. We don’t ask for ID documents. Verification is free.</Note>
    </SettingsShell>
  );
}
