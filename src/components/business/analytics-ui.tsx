'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api-client';
import type { Analytics } from '@/lib/analytics';
import ui from '@/app/venture/ui.module.css';

export function Change({ value }: { value: number | null }) {
  if (value === null) return <span className={ui.statNote}>new this period</span>;
  if (value === 0) return <span className={ui.statNote}>same as before</span>;
  return (
    <span className={ui.statNote}>
      <span className={value > 0 ? ui.up : ui.down}>
        {value > 0 ? '▲' : '▼'} {Math.abs(value)}%
      </span>{' '}
      vs previous period
    </span>
  );
}

export function Stat({ label, value, note }: { label: string; value: string | number; note?: React.ReactNode }) {
  return (
    <div className={ui.stat}>
      <span className={ui.statLabel}>{label}</span>
      <span className={ui.statValue}>{typeof value === 'number' ? value.toLocaleString() : value}</span>
      {note}
    </div>
  );
}

export function useAnalytics(days: number) {
  const [data, setData] = useState<Analytics | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    apiFetch<{ analytics: Analytics }>(`/api/business/analytics?days=${days}`).then((r) => {
      if (cancelled) return;
      if (r.ok) setData(r.data.analytics);
      else setError(r.data.message || 'Could not load analytics.');
    });
    return () => {
      cancelled = true;
    };
  }, [days]);
  return { data, error };
}
