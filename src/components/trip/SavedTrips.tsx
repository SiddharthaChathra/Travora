'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api-client';
import { formatMoney } from '@/lib/trip/budget';
import { shortDate } from '@/lib/trip/client';
import type { Currency } from '@/lib/trip/schema';
import ui from '@/app/venture/ui.module.css';
import s from './trip.module.css';

interface Row { id: string; title: string; startDate: string; endDate: string; total: number | null; currency: Currency | null; visibility: 'private' | 'link' }

/** Your latest saved trips (from your account), for the profile's Saved tab. Only you see this. */
export default function SavedTrips() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    apiFetch<{ trips: Row[] }>('/api/trips').then((r) => {
      if (cancelled) return;
      if (r.ok) setRows(r.data.trips.slice(0, 3));
      else setFailed(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <section aria-labelledby="saved-trips-h" style={{ display: 'grid', gap: 12 }}>
      <div className={s.footer}>
        <h3 id="saved-trips-h" className={s.itemTitle}>My planned trips</h3>
        <Link href="/trips" className={ui.ghost}>See all</Link>
      </div>
      {failed ? (
        <p className={s.hint}>Couldn’t load your trips. <Link href="/trips">Open your trips</Link></p>
      ) : rows === null ? (
        <p className={s.hint} role="status">Loading…</p>
      ) : rows.length === 0 ? (
        <div className={`${ui.card} ${ui.empty}`}>
          <strong>No planned trips yet</strong>
          Build a day-by-day plan from real places, then edit and save it here.
          <Link href="/trip-planner" className={ui.primary}>Plan a trip</Link>
        </div>
      ) : (
        <ul className={s.tripList}>
          {rows.map((t) => (
            <li key={t.id}>
              <Link href={`/trips/${t.id}`} className={s.tripCard}>
                <strong className={s.itemTitle}>{t.title}</strong>
                <span className={s.facts}>
                  <span>{shortDate(t.startDate)} – {shortDate(t.endDate)}</span>
                  {t.total !== null && t.currency && <span>About {formatMoney(t.total, t.currency)}</span>}
                  {t.visibility === 'link' && <span className={s.badgeInfo}>Shared by link</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
