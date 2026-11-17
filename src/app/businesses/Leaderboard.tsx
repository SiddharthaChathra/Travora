'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { apiFetch } from '@/lib/api-client';
import Stars from '@/components/business/Stars';
import AccountBadge from '@/components/account/AccountBadge';
import ui from '@/app/venture/ui.module.css';

type Category = 'stay_food' | 'agency';
interface Entry {
  rank: number;
  username: string;
  avatarUrl: string | null;
  name: string;
  businessType: 'agency' | 'hotel' | 'restaurant';
  address: string;
  rating: number;
  reviewCount: number;
  verifiedReviews: number;
  responseRate: number;
}

/** Public leaderboard of verified businesses (formula: docs/RANKINGS.md). */
export default function Leaderboard() {
  const params = useSearchParams();
  const router = useRouter();
  const category: Category = params?.get('category') === 'agency' ? 'agency' : 'stay_food';
  const [data, setData] = useState<{ businesses: Entry[]; computedAt: string | null; category: Category } | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiFetch<{ businesses: Entry[]; computedAt: string | null }>(`/api/rankings/businesses?category=${category}&limit=50`).then((r) => {
      if (!cancelled && r.ok) setData({ ...r.data, category });
    });
    return () => {
      cancelled = true;
    };
  }, [category]);

  const loading = !data || data.category !== category;

  return (
    <main style={{ maxWidth: 760, margin: '0 auto', padding: '24px 16px 48px', display: 'grid', gap: 16 }}>
      <Link href="/" className={ui.ghost} style={{ justifySelf: 'start', paddingLeft: 0 }}>
        ‹ Back to Travora
      </Link>
      <div>
        <h1 className={ui.title}>Top travel businesses</h1>
        <p className={ui.subtitle}>
          Only verified businesses are ranked. The score weighs a review-based Bayesian average (newer and verified-visit reviews count more), the number of
          reviews, and how quickly they reply. Recomputed every hour.
        </p>
      </div>
      <div className={ui.tabs} role="tablist" aria-label="Category">
        {([['stay_food', 'Stays & food'], ['agency', 'Travel agencies']] as const).map(([v, label]) => (
          <button key={v} type="button" role="tab" aria-selected={category === v} className={`${ui.tab} ${category === v ? ui.tabOn : ''}`} onClick={() => router.replace(`/businesses?category=${v}`)}>
            {label}
          </button>
        ))}
      </div>
      {loading ? (
        <p className={ui.muted}>Loading…</p>
      ) : data.businesses.length === 0 ? (
        <div className={`${ui.card} ${ui.empty}`}>
          <strong>No ranked businesses yet</strong>
          Businesses appear here once they’re verified.
        </div>
      ) : (
        <ol className={ui.list} style={{ listStyle: 'none' }}>
          {data.businesses.map((b) => (
            <li key={b.username}>
              <Link href={`/u/${b.username}`} className={ui.card} style={{ textDecoration: 'none', gridTemplateColumns: 'auto 1fr', alignItems: 'center' }}>
                <span style={{ fontFamily: 'var(--font-title)', fontSize: 24, fontWeight: 800, color: b.rank <= 3 ? '#c2410c' : 'var(--text-muted)', minWidth: 36, textAlign: 'center' }} aria-label={`Rank ${b.rank}`}>
                  {b.rank}
                </span>
                <span style={{ display: 'grid', gap: 4, minWidth: 0 }}>
                  <span className={ui.rowTitle}>{b.name}</span>
                  <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <AccountBadge kind={b.businessType} size="sm" verification="verified" />
                    {b.reviewCount > 0 ? (
                      <span className={ui.meta} style={{ alignItems: 'center' }}>
                        <Stars value={b.rating} size={13} /> {b.rating} · {b.reviewCount} review{b.reviewCount === 1 ? '' : 's'}
                        {b.verifiedReviews > 0 && ` · ${b.verifiedReviews} verified`}
                      </span>
                    ) : (
                      <span className={ui.muted}>No reviews yet</span>
                    )}
                  </span>
                  <span className={ui.muted} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{b.address}</span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}
      {data?.computedAt && !loading && <p className={ui.muted}>Last updated {new Date(data.computedAt).toLocaleString()}.</p>}
    </main>
  );
}
