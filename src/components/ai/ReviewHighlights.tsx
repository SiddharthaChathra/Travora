'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api-client';
import { Sparkle } from './ai';

interface Highlights {
  summary: string;
  loved: string[];
  improve: string[];
}

/** "What travellers say": AI summary of reviews (only with 3+ reviews; cached server-side). */
export default function ReviewHighlights({ username, reviewCount }: { username: string; reviewCount: number }) {
  const [data, setData] = useState<{ highlights: Highlights; basedOn: number } | null>(null);

  useEffect(() => {
    if (reviewCount < 3) return;
    let cancelled = false;
    apiFetch<{ highlights: Highlights | null; basedOn?: number }>(`/api/users/${username}/review-highlights`).then((r) => {
      if (!cancelled && r.ok && r.data.highlights) setData({ highlights: r.data.highlights, basedOn: r.data.basedOn ?? reviewCount });
    });
    return () => {
      cancelled = true;
    };
  }, [username, reviewCount]);

  if (!data) return null;
  const { highlights: h } = data;
  return (
    <div style={{ display: 'grid', gap: 8, padding: 14, borderRadius: 14, background: 'var(--input-bg)', border: '1px solid var(--card-border)' }} aria-label="Summary of reviews">
      <strong style={{ fontSize: 14 }}>
        <Sparkle /> What travellers say
      </strong>
      <p style={{ margin: 0, fontSize: 14, lineHeight: 1.55, color: 'var(--text-secondary)' }}>{h.summary}</p>
      <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
        {h.loved.length > 0 && (
          <div>
            <span style={{ fontSize: 12, fontWeight: 800, color: '#1f7a4d' }}>Loved</span>
            <ul style={{ margin: '4px 0 0', paddingLeft: 18, fontSize: 13, color: 'var(--text-secondary)', display: 'grid', gap: 2 }}>
              {h.loved.map((x) => <li key={x}>{x}</li>)}
            </ul>
          </div>
        )}
        {h.improve.length > 0 && (
          <div>
            <span style={{ fontSize: 12, fontWeight: 800, color: '#b45309' }}>Could be better</span>
            <ul style={{ margin: '4px 0 0', paddingLeft: 18, fontSize: 13, color: 'var(--text-secondary)', display: 'grid', gap: 2 }}>
              {h.improve.map((x) => <li key={x}>{x}</li>)}
            </ul>
          </div>
        )}
      </div>
      <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>AI summary of {data.basedOn} reviews by Google Gemini. Read the reviews below for details.</span>
    </div>
  );
}
