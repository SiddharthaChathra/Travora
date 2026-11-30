'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api-client';
import ui from '@/app/venture/ui.module.css';
import s from './reels.module.css';

interface Reel {
  id: string;
  user: { username: string; avatar: string | null } | null;
  caption: string;
  location: string;
  media?: { url: string; type: 'image' | 'video' }[];
  likes: number | null;
  likesHidden?: boolean;
  commentsCount: number;
  likedByMe: boolean;
}

/** One reel: plays only while it's on screen (and is muted until the viewer taps it). */
function ReelCard({ reel, onLike }: { reel: Reel; onLike: (r: Reel) => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(true);
  const video = reel.media?.find((m) => m.type === 'video');
  const username = reel.user?.username ?? 'creator';

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && entry.intersectionRatio > 0.6) el.play().catch(() => undefined);
        else el.pause();
      },
      { threshold: [0, 0.6, 1] },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <article className={s.card} aria-label={`Reel by @${username}`}>
      {video ? (
        <video ref={ref} src={video.url} className={s.video} loop playsInline muted={muted} preload="metadata" onClick={() => setMuted((m) => !m)} />
      ) : (
        <div className={s.video} />
      )}
      <button type="button" className={s.mute} onClick={() => setMuted((m) => !m)} aria-label={muted ? 'Turn sound on' : 'Turn sound off'}>
        {muted ? 'Sound off' : 'Sound on'}
      </button>
      <div className={s.overlay}>
        <Link href={`/u/${username}`} className={s.user}>@{username}</Link>
        {reel.caption && <p className={s.caption}>{reel.caption}</p>}
        {reel.location && <span className={s.meta}>{reel.location}</span>}
      </div>
      <div className={s.actions}>
        <button type="button" className={`${s.action} ${reel.likedByMe ? s.liked : ''}`} onClick={() => onLike(reel)} aria-pressed={reel.likedByMe} aria-label={reel.likedByMe ? 'Unlike' : 'Like'}>
          <svg width="26" height="26" viewBox="0 0 24 24" fill={reel.likedByMe ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z" />
          </svg>
          {reel.likes !== null && <span>{reel.likes}</span>}
        </button>
        <span className={s.action} aria-label={`${reel.commentsCount} comments`}>
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M4 5h16v11H9l-5 4z" />
          </svg>
          <span>{reel.commentsCount}</span>
        </span>
      </div>
    </article>
  );
}

/** Reels from the server: short videos people posted as reels, newest first. */
export default function ReelsView({ onCreate }: { onCreate: () => void }) {
  const [reels, setReels] = useState<Reel[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    apiFetch<{ feed: Reel[] }>('/api/feed?kind=reel&limit=20').then((r) => {
      if (!alive) return;
      if (r.ok) setReels(r.data.feed);
      else {
        setReels([]);
        setError(r.data.message ?? 'Couldn’t load reels.');
      }
    });
    return () => {
      alive = false;
    };
  }, []);

  async function like(reel: Reel) {
    const next = !reel.likedByMe;
    // Optimistic, then the server's count wins.
    setReels((prev) => prev?.map((x) => (x.id === reel.id ? { ...x, likedByMe: next, likes: x.likes === null ? null : x.likes + (next ? 1 : -1) } : x)) ?? null);
    const r = await apiFetch<{ liked: boolean; likes: number | null }>(`/api/posts/${reel.id}/like`, { method: next ? 'POST' : 'DELETE' });
    setReels((prev) =>
      prev?.map((x) => (x.id === reel.id ? (r.ok ? { ...x, likedByMe: r.data.liked, likes: r.data.likes } : { ...x, likedByMe: reel.likedByMe, likes: reel.likes }) : x)) ?? null,
    );
  }

  if (reels === null) return <p className={s.status} role="status">Loading reels…</p>;
  if (reels.length === 0) {
    return (
      <div className={s.emptyWrap}>
        <div className={`${ui.card} ${ui.empty}`}>
          <strong>No reels yet</strong>
          {error || 'Short travel videos people share as reels will appear here. Be the first: post a video and choose “Reel”.'}
          <button type="button" className={ui.primary} onClick={onCreate}>Post a reel</button>
        </div>
      </div>
    );
  }
  return (
    <div className={s.scroller} aria-label="Reels">
      {reels.map((r) => (
        <ReelCard key={r.id} reel={r} onLike={like} />
      ))}
    </div>
  );
}
