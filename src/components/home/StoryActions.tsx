'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api-client';
import { STORY_REACTIONS } from '@/lib/story-reactions';

interface Viewer {
  username: string;
  name: string;
  avatar: string | null;
  viewedAt: string;
}

const bar: React.CSSProperties = { position: 'absolute', left: 0, right: 0, bottom: 0, padding: '12px', display: 'grid', gap: 8, background: 'linear-gradient(transparent, rgba(0,0,0,0.75))', zIndex: 3 };
const pill: React.CSSProperties = { font: 'inherit', fontSize: 14, minHeight: 40, padding: '0 14px', borderRadius: 999, border: '1px solid rgba(255,255,255,0.5)', background: 'rgba(0,0,0,0.35)', color: '#ffffff', cursor: 'pointer' };
const input: React.CSSProperties = { font: 'inherit', fontSize: 16, minHeight: 40, padding: '0 14px', borderRadius: 999, border: '1px solid rgba(255,255,255,0.6)', background: 'rgba(0,0,0,0.35)', color: '#ffffff', flex: 1, minWidth: 0 };
const panel: React.CSSProperties = { background: 'rgba(15,20,30,0.92)', borderRadius: 14, padding: 12, display: 'grid', gap: 8, maxHeight: '45vh', overflowY: 'auto', color: '#ffffff' };

/**
 * Actions under an open story. Someone else's: react, reply (both arrive in their messages) or send
 * it to a friend. Your own: who has seen it, and add it to a highlight.
 */
export default function StoryActions({
  storyId,
  isMine,
  owner,
  onPause,
  onToast,
}: {
  storyId: string;
  isMine: boolean;
  owner: string;
  onPause: (paused: boolean) => void;
  onToast: (text: string) => void;
}) {
  const [reply, setReply] = useState('');
  const [open, setOpen] = useState<null | 'share' | 'viewers' | 'highlight'>(null);
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [viewers, setViewers] = useState<Viewer[] | null>(null);
  const [highlights, setHighlights] = useState<{ id: string; title: string; storyIds: string[] }[] | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [typing, setTyping] = useState(false);

  // Fresh state for each story.
  const [forStory, setForStory] = useState(storyId);
  if (forStory !== storyId) {
    setForStory(storyId);
    setReply('');
    setOpen(null);
    setError('');
    setViewers(null);
  }

  useEffect(() => {
    if (!isMine) return;
    let alive = true;
    apiFetch<{ viewers: Viewer[] }>(`/api/stories/${storyId}/viewers`).then((r) => {
      if (alive && r.ok) setViewers(r.data.viewers);
    });
    return () => {
      alive = false;
    };
  }, [isMine, storyId]);

  // Like Instagram: the story holds still while you write a reply or use a panel.
  const pause = open !== null || reply.length > 0 || typing;
  useEffect(() => onPause(pause), [pause, onPause]);

  async function send(body: { text: string } | { reaction: string }) {
    setBusy(true);
    setError('');
    const r = await apiFetch(`/api/stories/${storyId}/reply`, { method: 'POST', json: body });
    setBusy(false);
    if (!r.ok) return setError(r.data.message ?? 'Couldn’t send. Please try again.');
    if ('text' in body) setReply('');
    onToast('reaction' in body ? `Sent ${body.reaction} to @${owner}` : `Reply sent to @${owner}`);
  }

  async function share(e: React.FormEvent) {
    e.preventDefault();
    const username = to.trim().replace(/^@/, '').toLowerCase();
    if (!username) return;
    setBusy(true);
    setError('');
    const r = await apiFetch(`/api/stories/${storyId}/share`, { method: 'POST', json: { receiverUsername: username } });
    setBusy(false);
    if (!r.ok) return setError(r.data.message ?? 'Couldn’t send it.');
    setTo('');
    setOpen(null);
    onToast(`Story sent to @${username}`);
  }

  async function openHighlights() {
    setOpen('highlight');
    const r = await apiFetch<{ highlights: { id: string; title: string; storyIds: string[] }[] }>('/api/highlights');
    setHighlights(r.ok ? r.data.highlights : []);
  }

  async function addTo(highlightId: string | null) {
    setBusy(true);
    setError('');
    const r = highlightId
      ? await apiFetch(`/api/highlights/${highlightId}`, { method: 'PATCH', json: { add: [storyId] } })
      : await apiFetch('/api/highlights', { method: 'POST', json: { title: newTitle.trim(), storyIds: [storyId] } });
    setBusy(false);
    if (!r.ok) return setError(r.data.message ?? 'Couldn’t add it.');
    setOpen(null);
    setNewTitle('');
    onToast('Added to your highlight');
  }

  const stop = (e: React.SyntheticEvent) => e.stopPropagation();

  if (isMine) {
    return (
      <div style={bar} onClick={stop}>
        {open === 'viewers' && (
          <div style={panel} role="region" aria-label="Story viewers">
            <strong>Seen by {viewers?.length ?? 0}</strong>
            {viewers?.length === 0 && <span style={{ opacity: 0.8 }}>No one yet.</span>}
            {viewers?.map((v) => (
              <Link key={v.username} href={`/u/${v.username}`} style={{ color: '#ffffff', textDecoration: 'none' }}>
                {v.name} <span style={{ opacity: 0.7 }}>@{v.username}</span>
              </Link>
            ))}
          </div>
        )}
        {open === 'highlight' && (
          <div style={panel} role="region" aria-label="Add to highlight">
            <strong>Add to highlight</strong>
            {highlights === null && <span>Loading…</span>}
            {highlights?.map((h) => (
              <button key={h.id} type="button" style={pill} onClick={() => addTo(h.id)} disabled={busy || h.storyIds.includes(storyId)}>
                {h.title}
                {h.storyIds.includes(storyId) ? ' ✓' : ''}
              </button>
            ))}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (newTitle.trim()) void addTo(null);
              }}
              style={{ display: 'flex', gap: 8 }}
            >
              <input style={input} value={newTitle} onChange={(e) => setNewTitle(e.target.value)} maxLength={30} placeholder="New highlight name" aria-label="New highlight name" />
              <button type="submit" style={pill} disabled={busy || !newTitle.trim()}>
                Create
              </button>
            </form>
          </div>
        )}
        {error && <span role="alert" style={{ color: '#ffb4b4', fontSize: 13 }}>{error}</span>}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" style={pill} onClick={() => setOpen(open === 'viewers' ? null : 'viewers')} aria-expanded={open === 'viewers'}>
            Seen by {viewers?.length ?? '…'}
          </button>
          <button type="button" style={pill} onClick={() => (open === 'highlight' ? setOpen(null) : openHighlights())} aria-expanded={open === 'highlight'}>
            Add to highlight
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={bar} onClick={stop}>
      {open === 'share' && (
        <form onSubmit={share} style={{ ...panel, display: 'flex', gap: 8 }} aria-label="Send story">
          <input style={input} value={to} onChange={(e) => setTo(e.target.value)} placeholder="Send to @username" aria-label="Send to username" autoCapitalize="none" autoFocus />
          <button type="submit" style={pill} disabled={busy || !to.trim()}>
            Send
          </button>
        </form>
      )}
      {error && <span role="alert" style={{ color: '#ffb4b4', fontSize: 13 }}>{error}</span>}
      <div style={{ display: 'flex', gap: 6, justifyContent: 'center', flexWrap: 'wrap' }} aria-label="Quick reactions">
        {STORY_REACTIONS.map((r) => (
          <button key={r} type="button" style={{ ...pill, fontSize: 20, padding: '0 10px' }} onClick={() => send({ reaction: r })} disabled={busy} aria-label={`React ${r}`}>
            {r}
          </button>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (reply.trim()) void send({ text: reply.trim() });
        }}
        style={{ display: 'flex', gap: 8 }}
      >
        <input style={input} value={reply} onChange={(e) => setReply(e.target.value)} placeholder={`Reply to @${owner}…`} aria-label="Reply to story" maxLength={1000} onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} />
        <button type="button" style={pill} onClick={() => setOpen(open === 'share' ? null : 'share')} aria-expanded={open === 'share'}>
          Share
        </button>
        {reply.trim() && (
          <button type="submit" style={pill} disabled={busy}>
            Send
          </button>
        )}
      </form>
    </div>
  );
}
