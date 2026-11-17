'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/lib/api-client';
import VerificationCard from '@/components/account/VerificationCard';
import TimeSeriesChart from '@/components/charts/TimeSeriesChart';
import Stars from '@/components/business/Stars';
import InsightsCard from '@/components/ai/InsightsCard';
import { Change, Stat, useAnalytics } from '@/components/business/analytics-ui';
import ui from '../ui.module.css';

interface Enquiry {
  id: string;
  message: string;
  createdAt: string;
  offeringTitle: string | null;
  traveller: { username: string; name: string } | null;
}
interface Review {
  id: string;
  rating: number;
  text: string;
  reply: string | null;
  author: { name: string } | null;
}

export default function VentureDashboardPage() {
  const { user } = useAuth();
  const { data } = useAnalytics(30);
  const [enquiries, setEnquiries] = useState<{ items: Enquiry[]; unread: number } | null>(null);
  const [reviews, setReviews] = useState<{ items: Review[]; average: number | null; count: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      apiFetch<{ enquiries: Enquiry[]; unread: number }>('/api/business/enquiries?status=new'),
      apiFetch<{ reviews: Review[]; summary: { average: number | null; count: number } }>('/api/business/reviews'),
    ]).then(([e, r]) => {
      if (cancelled) return;
      if (e.ok) setEnquiries({ items: e.data.enquiries.slice(0, 3), unread: e.data.unread });
      if (r.ok) setReviews({ items: r.data.reviews.slice(0, 3), average: r.data.summary.average, count: r.data.summary.count });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className={ui.page}>
      <VerificationCard />
      <div className={ui.pageHead}>
        <div>
          <h1 className={ui.title}>Hello, {user?.businessProfile?.businessName ?? user?.fullName}</h1>
          <p className={ui.subtitle}>Last 30 days.</p>
        </div>
        <Link href="/venture/analytics" className={ui.secondary}>
          Full analytics
        </Link>
      </div>

      <div className={ui.stats}>
        <Stat label="Profile views" value={data?.totals.profileViews ?? '—'} note={data ? <Change value={data.totals.profileViewsChange} /> : undefined} />
        <Stat label="Reach" value={data?.totals.reach ?? '—'} note={data ? <Change value={data.totals.reachChange} /> : undefined} />
        <Stat label="New enquiries" value={enquiries?.unread ?? '—'} note={data ? <span className={ui.statNote}>{data.totals.enquiries} in 30 days</span> : undefined} />
        <Stat
          label="Rating"
          value={reviews?.average ?? '—'}
          note={reviews ? <span className={ui.statNote}>{reviews.count} review{reviews.count === 1 ? '' : 's'}</span> : undefined}
        />
      </div>

      <section className={ui.card}>
        {data ? <TimeSeriesChart title="Profile views per day" unit="views" data={data.series.profileViews} /> : <p className={ui.muted}>Loading…</p>}
      </section>

      <InsightsCard days={30} />

      <div className={ui.grid2}>
        <section className={ui.card} aria-labelledby="dash-enquiries">
          <div className={ui.cardHead}>
            <h2 id="dash-enquiries" className={ui.cardTitle}>
              New enquiries
            </h2>
            <Link href="/venture/enquiries" className={ui.ghost}>
              Open inbox →
            </Link>
          </div>
          {!enquiries ? (
            <p className={ui.muted}>Loading…</p>
          ) : enquiries.items.length === 0 ? (
            <p className={ui.muted}>You’re all caught up.</p>
          ) : (
            <ul className={ui.list}>
              {enquiries.items.map((e) => (
                <li key={e.id} className={ui.row}>
                  <p className={ui.rowTitle}>{e.traveller?.name ?? 'Traveller'}</p>
                  <div className={ui.meta}>
                    <span>{new Date(e.createdAt).toLocaleDateString()}</span>
                    {e.offeringTitle && <span>{e.offeringTitle}</span>}
                  </div>
                  <p className={ui.text}>{e.message.length > 140 ? `${e.message.slice(0, 140)}…` : e.message}</p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={ui.card} aria-labelledby="dash-reviews">
          <div className={ui.cardHead}>
            <h2 id="dash-reviews" className={ui.cardTitle}>
              Latest reviews
            </h2>
            <Link href="/venture/reviews" className={ui.ghost}>
              All reviews →
            </Link>
          </div>
          {!reviews ? (
            <p className={ui.muted}>Loading…</p>
          ) : reviews.items.length === 0 ? (
            <p className={ui.muted}>No reviews yet. Share your profile link with past guests.</p>
          ) : (
            <ul className={ui.list}>
              {reviews.items.map((r) => (
                <li key={r.id} className={ui.row}>
                  <div className={ui.rowHead}>
                    <Stars value={r.rating} size={14} />
                    {!r.reply && <span className={`${ui.pill} ${ui.pillNew}`}>Needs reply</span>}
                  </div>
                  <p className={ui.text}>{r.text.length > 140 ? `${r.text.slice(0, 140)}…` : r.text}</p>
                  <span className={ui.muted}>— {r.author?.name ?? 'Traveller'}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className={ui.card}>
        <h2 className={ui.cardTitle}>Get more from Travora</h2>
        <div className={ui.actions}>
          <Link href="/venture/profile" className={ui.secondary}>Complete your profile</Link>
          <Link href="/venture/promotions" className={ui.secondary}>Create an offer</Link>
          {user && <Link href={`/u/${user.username}`} className={ui.secondary}>View public page</Link>}
          <Link href="/businesses" className={ui.secondary}>See the rankings</Link>
        </div>
      </section>
    </div>
  );
}
