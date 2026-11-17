'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api-client';
import Stars from '@/components/business/Stars';
import { AiNotice, Sparkle, askAi, useAiEnabled } from '@/components/ai/ai';
import ui from '../ui.module.css';

interface Review {
  id: string;
  rating: number;
  text: string;
  photos: { url: string }[];
  visitedOn: string | null;
  isVerifiedVisit: boolean;
  reply: string | null;
  hidden: boolean;
  createdAt: string;
  author: { username: string; name: string } | null;
}
interface Summary {
  average: number | null;
  count: number;
  distribution: number[];
}

export default function BusinessReviewsPage() {
  const [data, setData] = useState<{ reviews: Review[]; summary: Summary } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [filter, setFilter] = useState<'all' | 'unanswered'>('all');

  useEffect(() => {
    let cancelled = false;
    apiFetch<{ reviews: Review[]; summary: Summary }>('/api/business/reviews').then((r) => {
      if (!cancelled && r.ok) setData(r.data);
    });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  if (!data) return <div className={ui.page}><p className={ui.muted}>Loading…</p></div>;
  const shown = data.reviews.filter((r) => filter === 'all' || !r.reply);
  const unanswered = data.reviews.filter((r) => !r.reply && !r.hidden).length;

  return (
    <div className={ui.page}>
      <div className={ui.pageHead}>
        <div>
          <h1 className={ui.title}>Reviews</h1>
          <p className={ui.subtitle}>Replies are public. A thoughtful reply, even to a bad review, builds trust and counts towards your ranking.</p>
        </div>
      </div>
      <div className={ui.stats}>
        <div className={ui.stat}>
          <span className={ui.statLabel}>Average</span>
          <span className={ui.statValue}>{data.summary.average ?? '—'}</span>
          {data.summary.average !== null && <Stars value={data.summary.average} size={14} />}
        </div>
        <div className={ui.stat}>
          <span className={ui.statLabel}>Reviews</span>
          <span className={ui.statValue}>{data.summary.count}</span>
        </div>
        <div className={ui.stat}>
          <span className={ui.statLabel}>Verified visits</span>
          <span className={ui.statValue}>{data.reviews.filter((r) => r.isVerifiedVisit).length}</span>
        </div>
        <div className={ui.stat}>
          <span className={ui.statLabel}>Awaiting reply</span>
          <span className={ui.statValue}>{unanswered}</span>
        </div>
      </div>
      <div className={ui.tabs} role="tablist" aria-label="Filter reviews">
        {(['all', 'unanswered'] as const).map((v) => (
          <button key={v} type="button" role="tab" aria-selected={filter === v} className={`${ui.tab} ${filter === v ? ui.tabOn : ''}`} onClick={() => setFilter(v)}>
            {v === 'all' ? 'All' : `Awaiting reply (${unanswered})`}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <div className={`${ui.card} ${ui.empty}`}>
          <strong>{filter === 'all' ? 'No reviews yet' : 'You’ve replied to everything'}</strong>
          {filter === 'all' && 'Travellers can review you from your public profile. Completed enquiries become verified visits.'}
        </div>
      ) : (
        <ul className={ui.list}>
          {shown.map((r) => (
            <ReviewCard key={r.id} review={r} onChanged={() => setReloadKey((k) => k + 1)} />
          ))}
        </ul>
      )}
    </div>
  );
}

function ReviewCard({ review: r, onChanged }: { review: Review; onChanged: () => void }) {
  const [editing, setEditing] = useState(!r.reply);
  const [reply, setReply] = useState(r.reply ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const aiOn = useAiEnabled();
  const [drafts, setDrafts] = useState<string[]>([]);
  const [drafting, setDrafting] = useState(false);

  async function suggest() {
    setDrafting(true);
    setError(null);
    const res = await askAi<{ replies: string[] }>('/api/ai/business', { task: 'review_reply', reviewId: r.id });
    setDrafting(false);
    if (!res.ok) return setError(res.message);
    setDrafts(res.data.replies);
    setReply(res.data.replies[0] ?? '');
  }

  async function save() {
    setBusy(true);
    setError(null);
    const res = await apiFetch(`/api/business/reviews/${r.id}/reply`, { method: 'PUT', json: { reply } });
    setBusy(false);
    if (!res.ok) return setError(res.data.message || 'Could not save the reply.');
    setEditing(false);
    onChanged();
  }

  return (
    <li className={ui.card} style={r.hidden ? { opacity: 0.7 } : undefined}>
      <div className={ui.rowHead}>
        <div>
          <Stars value={r.rating} size={16} />
          <p className={ui.rowTitle} style={{ marginTop: 4 }}>
            {r.author ? <Link href={`/u/${r.author.username}`} style={{ color: 'inherit' }}>{r.author.name}</Link> : 'Deleted account'}
          </p>
          <div className={ui.meta}>
            <span>{new Date(r.createdAt).toLocaleDateString()}</span>
            {r.visitedOn && <span>Visited {new Date(`${r.visitedOn}T00:00:00`).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}</span>}
          </div>
        </div>
        <div className={ui.actions}>
          {r.isVerifiedVisit && <span className={`${ui.pill} ${ui.pillDone}`}>✓ Verified visit</span>}
          {r.hidden && <span className={`${ui.pill} ${ui.pillOff}`}>Hidden by moderators</span>}
        </div>
      </div>
      <p className={ui.text}>{r.text}</p>
      {r.photos.length > 0 && (
        <div className={ui.thumbs}>
          {r.photos.map((p) => (
            <div key={p.url} className={ui.thumb}>
              <img src={p.url} alt="Photo from the review" />
            </div>
          ))}
        </div>
      )}
      {!r.hidden &&
        (editing ? (
          <div className={ui.form}>
            <label className={ui.field}>
              Your public reply
              <textarea className={ui.textarea} value={reply} maxLength={1000} onChange={(e) => setReply(e.target.value)} placeholder="Thank you for staying with us…" />
            </label>
            {drafts.length > 1 && (
              <div className={ui.actions} aria-label="Other drafts">
                {drafts.map((d, i) => (
                  <button key={i} type="button" className={`${ui.chip} ${reply === d ? ui.chipOn : ''}`} onClick={() => setReply(d)}>
                    Draft {i + 1}
                  </button>
                ))}
              </div>
            )}
            {aiOn && <AiNotice />}
            {error && <p className={ui.error} role="alert">{error}</p>}
            <div className={ui.actions}>
              {aiOn && (
                <button type="button" className={ui.secondary} onClick={suggest} disabled={drafting}>
                  <Sparkle /> {drafting ? 'Writing…' : drafts.length ? 'Try again' : 'Suggest a reply'}
                </button>
              )}
              <button type="button" className={ui.primary} disabled={busy || !reply.trim()} onClick={save}>
                {busy ? 'Saving…' : r.reply ? 'Update reply' : 'Post reply'}
              </button>
              {r.reply && (
                <button type="button" className={ui.secondary} onClick={() => { setReply(r.reply ?? ''); setEditing(false); }}>
                  Cancel
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className={ui.row}>
            <span className={ui.statLabel}>Your reply</span>
            <p className={ui.text}>{r.reply}</p>
            <div className={ui.actions}>
              <button type="button" className={ui.ghost} onClick={() => setEditing(true)}>
                Edit reply
              </button>
            </div>
          </div>
        ))}
    </li>
  );
}
