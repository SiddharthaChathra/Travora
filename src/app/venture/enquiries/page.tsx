'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api-client';
import ui from '../ui.module.css';

type Status = 'new' | 'replied' | 'completed' | 'declined';
interface Enquiry {
  id: string;
  travelDate: string | null;
  nights: number | null;
  adults: number;
  children: number;
  message: string;
  contactPhone: string | null;
  status: Status;
  reply: string | null;
  repliedAt: string | null;
  createdAt: string;
  offeringTitle: string | null;
  offerTitle: string | null;
  traveller: { username: string; name: string; avatar: string | null } | null;
}

const FILTERS: ['all' | Status, string][] = [
  ['new', 'New'],
  ['replied', 'Replied'],
  ['completed', 'Completed'],
  ['declined', 'Declined'],
  ['all', 'All'],
];
const PILL: Record<Status, string> = { new: ui.pillNew, replied: ui.pillReplied, completed: ui.pillDone, declined: ui.pillOff };
const LABEL: Record<Status, string> = { new: 'New', replied: 'Replied', completed: 'Completed', declined: 'Declined' };
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export default function EnquiriesPage() {
  const [filter, setFilter] = useState<'all' | Status>('new');
  const [items, setItems] = useState<Enquiry[] | null>(null);
  const [unread, setUnread] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    apiFetch<{ enquiries: Enquiry[]; unread: number }>(`/api/business/enquiries?status=${filter}`).then((r) => {
      if (cancelled || !r.ok) return;
      setItems(r.data.enquiries);
      setUnread(r.data.unread);
    });
    return () => {
      cancelled = true;
    };
  }, [filter, reloadKey]);

  return (
    <div className={ui.page}>
      <div className={ui.pageHead}>
        <div>
          <h1 className={ui.title}>Enquiries</h1>
          <p className={ui.subtitle}>
            Leads from travellers. Replying within 48 hours improves your ranking. Mark a trip, stay or meal as completed so the traveller’s review shows “Verified visit”.
          </p>
        </div>
      </div>
      <div className={ui.tabs} role="tablist" aria-label="Filter enquiries">
        {FILTERS.map(([v, label]) => (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={filter === v}
            className={`${ui.tab} ${filter === v ? ui.tabOn : ''}`}
            onClick={() => {
              if (v === filter) return;
              setItems(null);
              setFilter(v);
            }}
          >
            {label}
            {v === 'new' && unread > 0 ? ` (${unread})` : ''}
          </button>
        ))}
      </div>
      {items === null ? (
        <p className={ui.muted}>Loading…</p>
      ) : items.length === 0 ? (
        <div className={`${ui.card} ${ui.empty}`}>
          <strong>{filter === 'new' ? 'No new enquiries' : 'Nothing here'}</strong>
          When travellers tap “Enquire” on your profile or offers, their messages appear here.
        </div>
      ) : (
        <ul className={ui.list}>
          {items.map((e) => (
            <EnquiryCard key={e.id} enquiry={e} onChanged={() => setReloadKey((k) => k + 1)} />
          ))}
        </ul>
      )}
    </div>
  );
}

function EnquiryCard({ enquiry: e, onChanged }: { enquiry: Enquiry; onChanged: () => void }) {
  const [reply, setReply] = useState(e.reply ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function update(status: 'replied' | 'completed' | 'declined') {
    setBusy(true);
    setError(null);
    const r = await apiFetch(`/api/business/enquiries/${e.id}`, { method: 'PATCH', json: { status, reply: reply.trim() || undefined } });
    setBusy(false);
    if (r.ok) onChanged();
    else setError(r.data.message || 'Could not update.');
  }

  const party = `${e.adults} adult${e.adults === 1 ? '' : 's'}${e.children ? `, ${e.children} child${e.children === 1 ? '' : 'ren'}` : ''}`;
  return (
    <li className={ui.card}>
      <div className={ui.rowHead}>
        <div>
          <p className={ui.rowTitle}>
            {e.traveller ? (
              <Link href={`/u/${e.traveller.username}`} style={{ color: 'inherit' }}>
                {e.traveller.name} <span style={{ fontWeight: 500, color: 'var(--text-muted)' }}>@{e.traveller.username}</span>
              </Link>
            ) : (
              'Deleted account'
            )}
          </p>
          <div className={ui.meta}>
            <span>{when(e.createdAt)}</span>
            {e.offeringTitle && <span>About: {e.offeringTitle}</span>}
            {e.offerTitle && <span>Offer: {e.offerTitle}</span>}
          </div>
        </div>
        <span className={`${ui.pill} ${PILL[e.status]}`}>{LABEL[e.status]}</span>
      </div>
      <div className={ui.meta}>
        {e.travelDate && <span>📅 {new Date(`${e.travelDate}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</span>}
        {e.nights && <span>{e.nights} night{e.nights === 1 ? '' : 's'}</span>}
        <span>👥 {party}</span>
        {e.contactPhone && (
          <a href={`tel:${e.contactPhone.replace(/[^+0-9]/g, '')}`} style={{ color: 'var(--primary)', fontWeight: 700 }}>
            📞 {e.contactPhone}
          </a>
        )}
      </div>
      <p className={ui.text}>{e.message}</p>

      {e.status !== 'declined' && (
        <label className={ui.field}>
          {e.reply ? 'Your reply' : 'Reply'}
          <textarea className={ui.textarea} value={reply} maxLength={1000} onChange={(ev) => setReply(ev.target.value)} placeholder="Thanks for your enquiry! For those dates we have…" />
        </label>
      )}
      {error && (
        <p className={ui.error} role="alert">
          {error}
        </p>
      )}
      <div className={ui.actions}>
        {e.status !== 'declined' && (
          <button type="button" className={ui.primary} disabled={busy || !reply.trim() || reply.trim() === (e.reply ?? '')} onClick={() => update('replied')}>
            {e.reply ? 'Update reply' : 'Send reply'}
          </button>
        )}
        {e.status !== 'completed' && e.status !== 'declined' && (
          <button type="button" className={ui.secondary} disabled={busy} onClick={() => update('completed')}>
            Mark completed
          </button>
        )}
        {e.status === 'new' && (
          <button type="button" className={ui.danger} disabled={busy} onClick={() => update('declined')}>
            Decline
          </button>
        )}
      </div>
    </li>
  );
}
