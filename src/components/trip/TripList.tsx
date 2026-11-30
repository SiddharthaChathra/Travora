'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/lib/api-client';
import { formatMoney } from '@/lib/trip/budget';
import { shortDate } from '@/lib/trip/client';
import type { Currency } from '@/lib/trip/schema';
import ui from '@/app/venture/ui.module.css';
import s from './trip.module.css';

interface Row {
  id: string;
  title: string;
  startDate: string;
  endDate: string;
  visibility: 'private' | 'link';
  total: number | null;
  currency: Currency | null;
  stops: string[];
}

/** Your saved trips. Private to you; ones shared by link are marked. */
export default function TripList() {
  const { user, loading } = useAuth();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    apiFetch<{ trips: Row[] }>('/api/trips').then((r) => {
      if (cancelled) return;
      if (r.ok) setRows(r.data.trips);
      else setError(r.data.message ?? 'Couldn’t load your trips.');
    });
    return () => {
      cancelled = true;
    };
  }, [user]);

  return (
    <main className={s.shell}>
      <Link href="/" className={s.back}>‹ Back to Travora</Link>
      <header className={s.footer}>
        <h1 className={s.h1}>Your trips</h1>
        <Link href="/trip-planner" className={ui.primary}>Plan a trip</Link>
      </header>
      {!loading && !user ? (
        <div className={`${ui.card} ${ui.empty}`}>
          <strong>Log in to see your trips</strong>
          <Link href="/" className={ui.primary}>Log in</Link>
        </div>
      ) : error ? (
        <p className={s.fieldError} role="alert">{error}</p>
      ) : rows === null ? (
        <p className={s.hint} role="status">Loading…</p>
      ) : rows.length === 0 ? (
        <div className={`${ui.card} ${ui.empty}`}>
          <strong>No trips yet</strong>
          Tell the planner where and when, and it builds a day-by-day plan from real places that you can edit.
          <Link href="/trip-planner" className={ui.primary}>Plan your first trip</Link>
        </div>
      ) : (
        <ul className={s.tripList}>
          {rows.map((t) => (
            <li key={t.id}>
              <Link href={`/trips/${t.id}`} className={s.tripCard}>
                <strong className={s.itemTitle}>{t.title}</strong>
                <span className={s.facts}>
                  <span>
                    {shortDate(t.startDate)} – {shortDate(t.endDate)}
                  </span>
                  <span>{t.stops.map((x) => x.split(',')[0]).join(', ')}</span>
                  {t.total !== null && t.currency && <span>About {formatMoney(t.total, t.currency)}</span>}
                  {t.visibility === 'link' && <span className={s.badgeInfo}>Shared by link</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
