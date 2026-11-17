'use client';

import { useState } from 'react';
import { AiNotice, Sparkle, askAi, useAiEnabled } from './ai';
import ui from '@/app/venture/ui.module.css';

interface Insights {
  headline: string;
  insights: { title: string; detail: string }[];
  actions: string[];
}

/** Plain-language summary of the business's numbers, with next steps. Only aggregate numbers are sent. */
export default function InsightsCard({ days }: { days: 7 | 30 | 90 }) {
  const aiOn = useAiEnabled();
  const [data, setData] = useState<{ days: number; insights: Insights } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!aiOn) return null;
  const shown = data && data.days === days ? data.insights : null;

  async function load() {
    setLoading(true);
    setError(null);
    const r = await askAi<Insights>('/api/ai/business', { task: 'insights', days });
    setLoading(false);
    if (r.ok) setData({ days, insights: r.data });
    else setError(r.message);
  }

  return (
    <section className={ui.card} aria-labelledby="ai-insights-title" aria-busy={loading}>
      <div className={ui.cardHead}>
        <h2 id="ai-insights-title" className={ui.cardTitle}>
          <Sparkle /> Insights
        </h2>
        <button type="button" className={ui.secondary} onClick={load} disabled={loading}>
          {loading ? 'Reading your numbers…' : shown ? 'Refresh' : `Explain my last ${days} days`}
        </button>
      </div>
      {!shown && !error && <p className={ui.muted}>Get a plain-language summary of how your profile is doing and what to try next.</p>}
      {error && <p className={ui.error} role="alert">{error}</p>}
      {shown && (
        <>
          <p className={ui.text} style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{shown.headline}</p>
          <ul className={ui.list}>
            {shown.insights.map((i) => (
              <li key={i.title} className={ui.row}>
                <span className={ui.rowTitle}>{i.title}</span>
                <span className={ui.text}>{i.detail}</span>
              </li>
            ))}
          </ul>
          <div>
            <span className={ui.statLabel}>Try next</span>
            <ul style={{ margin: '6px 0 0', paddingLeft: 20, display: 'grid', gap: 4, fontSize: 14, color: 'var(--text-secondary)' }}>
              {shown.actions.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </div>
        </>
      )}
      <AiNotice />
    </section>
  );
}
