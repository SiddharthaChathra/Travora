'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/lib/api-client';
import ui from '@/app/venture/ui.module.css';

interface Enquiry {
  id: string;
  message: string;
  status: 'new' | 'replied' | 'completed' | 'declined';
  reply: string | null;
  repliedAt: string | null;
  createdAt: string;
  travelDate: string | null;
  business: { username: string; name: string } | null;
}
const STATUS: Record<Enquiry['status'], [string, string]> = {
  new: ['Waiting for reply', ui.pillNew],
  replied: ['Replied', ui.pillReplied],
  completed: ['Completed', ui.pillDone],
  declined: ['Declined', ui.pillOff],
};

/** A traveller's own enquiries and the businesses' replies. */
export default function MyEnquiriesPage() {
  const { user, loading } = useAuth();
  const [items, setItems] = useState<Enquiry[] | null>(null);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    apiFetch<{ enquiries: Enquiry[] }>('/api/enquiries').then((r) => {
      if (!cancelled && r.ok) setItems(r.data.enquiries);
    });
    return () => {
      cancelled = true;
    };
  }, [user]);

  return (
    <main style={{ maxWidth: 720, margin: '0 auto', padding: '24px 16px 48px', display: 'grid', gap: 16 }}>
      <Link href="/" className={ui.ghost} style={{ justifySelf: 'start', paddingLeft: 0 }}>
        ‹ Back to Travora
      </Link>
      <h1 className={ui.title}>My enquiries</h1>
      {!loading && !user ? (
        <p className={ui.text}>
          <Link href="/">Log in</Link> to see your enquiries.
        </p>
      ) : items === null ? (
        <p className={ui.muted}>Loading…</p>
      ) : items.length === 0 ? (
        <div className={`${ui.card} ${ui.empty}`}>
          <strong>No enquiries yet</strong>
          Tap “Enquire” on a hotel, restaurant or agency profile to ask about dates, prices or packages.
          <Link href="/businesses" className={ui.secondary}>Browse top businesses</Link>
        </div>
      ) : (
        <ul className={ui.list}>
          {items.map((e) => (
            <li key={e.id} className={ui.card}>
              <div className={ui.rowHead}>
                <p className={ui.rowTitle}>{e.business ? <Link href={`/u/${e.business.username}`} style={{ color: 'inherit' }}>{e.business.name}</Link> : 'Business'}</p>
                <span className={`${ui.pill} ${STATUS[e.status][1]}`}>{STATUS[e.status][0]}</span>
              </div>
              <div className={ui.meta}>
                <span>Sent {new Date(e.createdAt).toLocaleDateString()}</span>
                {e.travelDate && <span>For {new Date(`${e.travelDate}T00:00:00`).toLocaleDateString()}</span>}
              </div>
              <p className={ui.text}>{e.message}</p>
              {e.reply && (
                <div className={ui.row}>
                  <span className={ui.statLabel}>Reply{e.repliedAt ? ` · ${new Date(e.repliedAt).toLocaleDateString()}` : ''}</span>
                  <p className={ui.text}>{e.reply}</p>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
