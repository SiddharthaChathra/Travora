'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/lib/api-client';
import ui from '@/app/venture/ui.module.css';

type Status = 'open' | 'actioned' | 'dismissed';
interface Item {
  key: string;
  reportId: string;
  targetType: 'review' | 'post' | 'comment' | 'user';
  count: number;
  reasons: string[];
  details: { by: string; text: string }[];
  firstReportedAt: string;
  preview: { title: string; body: string; image?: string | null; hidden?: boolean; link: string } | null;
}

const ACTIONS: Record<Item['targetType'], [string, string, string][]> = {
  review: [['hide', 'Hide review', ui.danger], ['dismiss', 'Keep (dismiss)', ui.secondary]],
  post: [['remove', 'Remove post', ui.danger], ['dismiss', 'Keep (dismiss)', ui.secondary]],
  comment: [['remove', 'Remove comment', ui.danger], ['dismiss', 'Keep (dismiss)', ui.secondary]],
  user: [['dismiss', 'Dismiss', ui.secondary]],
};

/** Staff moderation queue for reported reviews, posts, comments and accounts. */
export default function AdminReportsPage() {
  const { user, loading } = useAuth();
  const [status, setStatus] = useState<Status>('open');
  const [items, setItems] = useState<Item[] | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!user?.isAdmin) return;
    let cancelled = false;
    apiFetch<{ items: Item[] }>(`/api/admin/reports?status=${status}`).then((r) => {
      if (!cancelled && r.ok) setItems(r.data.items);
    });
    return () => {
      cancelled = true;
    };
  }, [user?.isAdmin, status, reloadKey]);

  async function act(item: Item, action: string) {
    const r = await apiFetch(`/api/admin/reports/${item.reportId}`, { method: 'POST', json: { action } });
    if (r.ok) setReloadKey((k) => k + 1);
    else alert(r.data.message || 'Could not apply that action.');
  }

  if (loading) return <main style={{ padding: 24 }}>Loading…</main>;
  if (!user) return <main style={{ padding: 24 }}>Log in with your Travora staff account. <Link href="/">Go to log in</Link></main>;
  if (!user.isAdmin) return <main style={{ padding: 24 }}>Page not found. <Link href="/">Back to Travora</Link></main>;

  return (
    <main style={{ maxWidth: 860, margin: '0 auto', padding: '24px 16px 48px', display: 'grid', gap: 16 }}>
      <div className={ui.pageHead}>
        <div>
          <h1 className={ui.title}>Reports</h1>
          <p className={ui.subtitle}>Hidden reviews stay on record but don’t count towards ratings or rankings. Every action is audit-logged.</p>
        </div>
        <Link href="/admin/verifications" className={ui.secondary}>Business verification</Link>
      </div>
      <div className={ui.tabs} role="tablist" aria-label="Status">
        {(['open', 'actioned', 'dismissed'] as const).map((s) => (
          <button key={s} type="button" role="tab" aria-selected={status === s} className={`${ui.tab} ${status === s ? ui.tabOn : ''}`} onClick={() => { if (s !== status) { setItems(null); setStatus(s); } }}>
            {s[0].toUpperCase() + s.slice(1)}
          </button>
        ))}
      </div>
      {items === null ? (
        <p className={ui.muted}>Loading…</p>
      ) : items.length === 0 ? (
        <div className={`${ui.card} ${ui.empty}`}><strong>{status === 'open' ? 'Nothing to review' : 'Nothing here'}</strong></div>
      ) : (
        <ul className={ui.list}>
          {items.map((it) => (
            <li key={it.key} className={ui.card} aria-label={it.preview?.title ?? 'Deleted item'}>
              <div className={ui.rowHead}>
                <div>
                  <p className={ui.rowTitle}>{it.preview?.title ?? `Deleted ${it.targetType}`}</p>
                  <div className={ui.meta}>
                    <span className={`${ui.pill} ${ui.pillNew}`}>{it.count} report{it.count === 1 ? '' : 's'}</span>
                    <span>{it.reasons.join(', ')}</span>
                    <span>since {new Date(it.firstReportedAt).toLocaleDateString()}</span>
                    {it.preview?.hidden && <span className={`${ui.pill} ${ui.pillOff}`}>Hidden</span>}
                  </div>
                </div>
                {it.preview && <Link href={it.preview.link} className={ui.ghost} target="_blank">Open ↗</Link>}
              </div>
              {it.preview?.image && <img src={it.preview.image} alt="" style={{ maxWidth: 220, borderRadius: 12 }} />}
              {it.preview?.body && <p className={ui.text}>{it.preview.body}</p>}
              {it.details.map((d, i) => (
                <p key={i} className={ui.muted}>@{d.by}: “{d.text}”</p>
              ))}
              {status === 'open' && it.preview && (
                <div className={ui.actions}>
                  {ACTIONS[it.targetType].map(([action, label, cls]) => (
                    <button key={action} type="button" className={cls} onClick={() => act(it, action)}>{label}</button>
                  ))}
                </div>
              )}
              {status !== 'open' && it.targetType === 'review' && it.preview?.hidden && (
                <div className={ui.actions}>
                  <button type="button" className={ui.secondary} onClick={() => act(it, 'restore')}>Restore review</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
