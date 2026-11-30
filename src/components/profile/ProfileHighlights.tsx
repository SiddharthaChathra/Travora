'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api-client';
import { useDialog } from '@/components/business/useDialog';
import ui from '@/app/venture/ui.module.css';

interface Story {
  id: string;
  mediaUrl: string;
  mediaType: 'image' | 'video';
  caption: string | null;
  createdAt: string;
  closeFriends: boolean;
}
interface Highlight {
  id: string;
  title: string;
  stories: Story[];
}

/** Story highlights under a profile header. Hidden entirely when there are none to show. */
export default function ProfileHighlights({ username, isOwner }: { username: string; isOwner: boolean }) {
  const [items, setItems] = useState<Highlight[]>([]);
  const [open, setOpen] = useState<Highlight | null>(null);
  const [index, setIndex] = useState(0);
  const [error, setError] = useState('');
  const ref = useDialog(open !== null);

  useEffect(() => {
    let alive = true;
    apiFetch<{ highlights: Highlight[] }>(`/api/users/${encodeURIComponent(username)}/highlights`).then((r) => {
      if (alive && r.ok) setItems(r.data.highlights);
    });
    return () => {
      alive = false;
    };
  }, [username]);

  if (items.length === 0) return null;
  const story = open?.stories[index];

  async function removeStory() {
    if (!open || !story) return;
    const r = await apiFetch(`/api/highlights/${open.id}`, { method: 'PATCH', json: { remove: [story.id] } });
    if (!r.ok) return setError(r.data.message ?? 'Couldn’t remove it.');
    const next = { ...open, stories: open.stories.filter((s) => s.id !== story.id) };
    setItems((prev) => prev.map((h) => (h.id === open.id ? next : h)));
    setOpen(next);
    setIndex((i) => Math.max(0, Math.min(i, next.stories.length - 1)));
  }

  async function deleteHighlight() {
    if (!open) return;
    const r = await apiFetch(`/api/highlights/${open.id}`, { method: 'DELETE' });
    if (!r.ok) return setError(r.data.message ?? 'Couldn’t delete it.');
    setItems((prev) => prev.filter((h) => h.id !== open.id));
    setOpen(null);
  }

  return (
    <>
      <ul aria-label="Highlights" style={{ listStyle: 'none', margin: '16px 0 0', padding: '0 0 4px', display: 'flex', gap: 16, overflowX: 'auto' }}>
        {items.map((h) => (
          <li key={h.id}>
            <button
              type="button"
              onClick={() => {
                setOpen(h);
                setIndex(0);
                setError('');
              }}
              style={{ display: 'grid', justifyItems: 'center', gap: 6, border: 0, background: 'none', cursor: 'pointer', color: 'var(--text-primary)', font: 'inherit', fontSize: 12, width: 72 }}
            >
              <span style={{ width: 64, height: 64, borderRadius: '50%', overflow: 'hidden', border: '2px solid var(--card-border)', background: 'var(--input-bg)', display: 'block' }}>
                {h.stories[0] &&
                  (h.stories[0].mediaType === 'video' ? (
                    <video src={h.stories[0].mediaUrl} muted playsInline preload="metadata" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : (
                    <img src={h.stories[0].mediaUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ))}
              </span>
              <span style={{ maxWidth: 72, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{h.title}</span>
            </button>
          </li>
        ))}
      </ul>

      <dialog ref={ref} className={ui.dialog} onClose={() => setOpen(null)} aria-labelledby="hl-title" style={{ maxWidth: 420 }}>
        {open && (
          <div className={ui.dialogBody}>
            <h2 id="hl-title" className={ui.dialogTitle}>
              {open.title}
            </h2>
            {story ? (
              <>
                {story.mediaType === 'video' ? (
                  <video key={story.id} src={story.mediaUrl} controls playsInline style={{ width: '100%', maxHeight: '60vh', borderRadius: 12, background: '#000' }} />
                ) : (
                  <img src={story.mediaUrl} alt={story.caption ?? 'Highlight'} style={{ width: '100%', maxHeight: '60vh', objectFit: 'contain', borderRadius: 12, background: '#000' }} />
                )}
                {story.caption && <p className={ui.text}>{story.caption}</p>}
                <p className={ui.text} style={{ fontSize: 12 }}>
                  {index + 1} of {open.stories.length} · {new Date(story.createdAt).toLocaleDateString()}
                </p>
              </>
            ) : (
              <p className={ui.text}>This highlight is empty.</p>
            )}
            {error && <p className={ui.error} role="alert">{error}</p>}
            <div className={ui.actions}>
              <button type="button" className={ui.secondary} onClick={() => setIndex((i) => i - 1)} disabled={index === 0}>
                Previous
              </button>
              <button type="button" className={ui.secondary} onClick={() => setIndex((i) => i + 1)} disabled={!open || index >= open.stories.length - 1}>
                Next
              </button>
              <button type="button" className={ui.ghost} onClick={() => setOpen(null)}>
                Close
              </button>
            </div>
            {isOwner && (
              <div className={ui.actions}>
                {story && (
                  <button type="button" className={ui.secondary} onClick={removeStory}>
                    Remove this story
                  </button>
                )}
                <button type="button" className={ui.danger} onClick={deleteHighlight}>
                  Delete highlight
                </button>
              </div>
            )}
          </div>
        )}
      </dialog>
    </>
  );
}
