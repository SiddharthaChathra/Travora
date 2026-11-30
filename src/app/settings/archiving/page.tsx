'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api-client';
import { Loading, Note, SettingsShell, StatusLine } from '@/components/settings/kit';
import ui from '@/app/venture/ui.module.css';
import styles from '../privacy/privacy.module.css';

interface ArchivedStory {
  id: string;
  mediaUrl: string;
  mediaType: 'image' | 'video';
  caption: string | null;
  createdAt: string;
  active: boolean;
  closeFriends: boolean;
}

/** Your story archive (stories stay here after 24 hours) and a download of all your data. */
export default function ArchivingPage() {
  const [stories, setStories] = useState<ArchivedStory[] | null>(null);
  const [status, setStatus] = useState<{ ok: boolean; text: string }>({ ok: true, text: '' });
  const [busy, setBusy] = useState<string | null>(null);
  const [highlights, setHighlights] = useState<{ id: string; title: string; storyIds: string[] }[]>([]);

  useEffect(() => {
    let alive = true;
    apiFetch<{ stories: ArchivedStory[] }>('/api/stories/archive').then((r) => {
      if (!alive) return;
      setStories(r.ok ? r.data.stories : []);
      if (!r.ok) setStatus({ ok: false, text: r.data.message ?? 'Couldn’t load your archive.' });
    });
    apiFetch<{ highlights: { id: string; title: string; storyIds: string[] }[] }>('/api/highlights').then((r) => {
      if (alive && r.ok) setHighlights(r.data.highlights);
    });
    return () => {
      alive = false;
    };
  }, []);

  /** Adds a story to a highlight; '' + a typed name makes a new one. */
  async function addToHighlight(storyId: string, choice: string) {
    if (!choice) return;
    let r;
    if (choice === 'new') {
      const title = window.prompt('Name for the new highlight (up to 30 characters)')?.trim();
      if (!title) return;
      r = await apiFetch<{ highlight: { id: string; title: string; storyIds: string[] } }>('/api/highlights', { method: 'POST', json: { title, storyIds: [storyId] } });
      if (r.ok) setHighlights((prev) => [...prev, (r!.data as { highlight: { id: string; title: string; storyIds: string[] } }).highlight]);
    } else {
      r = await apiFetch(`/api/highlights/${choice}`, { method: 'PATCH', json: { add: [storyId] } });
      if (r.ok) setHighlights((prev) => prev.map((h) => (h.id === choice ? { ...h, storyIds: [...h.storyIds, storyId] } : h)));
    }
    setStatus(r.ok ? { ok: true, text: 'Added to your highlight. It shows on your profile.' } : { ok: false, text: r.data.message ?? 'Couldn’t add it.' });
  }

  async function remove(id: string) {
    setBusy(id);
    const r = await apiFetch(`/api/stories/${id}`, { method: 'DELETE' });
    setBusy(null);
    if (!r.ok) return setStatus({ ok: false, text: r.data.message ?? 'Couldn’t delete that story.' });
    setStories((prev) => prev?.filter((s) => s.id !== id) ?? null);
    setStatus({ ok: true, text: 'Story deleted.' });
  }

  return (
    <SettingsShell title="Archive and download" subtitle="Your past stories, and a copy of your data">
      <div className={styles.card}>
        <div className={styles.cardText}>
          <span className={styles.label}>Download your data</span>
          <span className={styles.help}>A JSON file with your account, settings, posts, comments, stories, follows, messages, trips, reviews and enquiries.</span>
        </div>
        <a className={ui.secondary} href="/api/user/export" download style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>
          Download
        </a>
      </div>

      <h3 className={styles.label}>Story archive</h3>
      <StatusLine ok={status.ok} text={status.text} />
      {stories === null ? (
        <Loading />
      ) : stories.length === 0 ? (
        <div className={styles.card}>
          <span className={styles.help}>You haven’t shared any stories yet.</span>
        </div>
      ) : (
        <ul className={ui.list} aria-label="Story archive" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))' }}>
          {stories.map((s) => (
            <li key={s.id} className={ui.card} style={{ display: 'grid', gap: 6, padding: 8 }}>
              {s.mediaType === 'video' ? (
                <video src={s.mediaUrl} muted playsInline preload="metadata" style={{ width: '100%', aspectRatio: '9 / 16', objectFit: 'cover', borderRadius: 10, background: '#000' }} />
              ) : (
                <img src={s.mediaUrl} alt={s.caption ?? 'Story'} style={{ width: '100%', aspectRatio: '9 / 16', objectFit: 'cover', borderRadius: 10 }} />
              )}
              <span className={styles.help}>
                {new Date(s.createdAt).toLocaleDateString()}
                {s.active ? ' · live now' : ''}
                {s.closeFriends ? ' · close friends' : ''}
              </span>
              <select className={ui.select} aria-label="Add to highlight" value="" onChange={(e) => addToHighlight(s.id, e.target.value)}>
                <option value="">Add to highlight…</option>
                {highlights.filter((h) => !h.storyIds.includes(s.id)).map((h) => (
                  <option key={h.id} value={h.id}>{h.title}</option>
                ))}
                <option value="new">New highlight…</option>
              </select>
              <button type="button" className={ui.ghost} onClick={() => remove(s.id)} disabled={busy === s.id}>
                {busy === s.id ? 'Deleting…' : 'Delete'}
              </button>
            </li>
          ))}
        </ul>
      )}
      <Note>Only you can see your archive. Deleting a story removes it everywhere, including from the tray if it’s still live.</Note>
    </SettingsShell>
  );
}
