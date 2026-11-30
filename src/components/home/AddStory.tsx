'use client';

import { useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api-client';
import { uploadMedia } from '@/lib/upload-client';
import { useDialog } from '@/components/business/useDialog';
import ui from '@/app/venture/ui.module.css';

/**
 * "Your story" at the start of the stories tray: pick a photo or video, add a caption, choose who
 * sees it (everyone who follows you, or just your Close friends) and share. Stories last 24 hours.
 */
export default function AddStory({ avatar, onPosted }: { avatar: string | null; onPosted: () => void }) {
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [caption, setCaption] = useState('');
  const [audience, setAudience] = useState<'everyone' | 'close_friends'>('everyone');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const ref = useDialog(open);

  function close() {
    setOpen(false);
    setFile(null);
    setCaption('');
    setAudience('everyone');
    setError('');
    setProgress(0);
  }

  async function share() {
    if (!file) return setError('Choose a photo or video first.');
    setBusy(true);
    setError('');
    const up = await uploadMedia([file], setProgress);
    if (!up.ok) {
      setBusy(false);
      return setError(up.message);
    }
    const media = up.media[0];
    const r = await apiFetch('/api/stories', {
      method: 'POST',
      json: { mediaUrl: media.url, mediaType: media.type, caption: caption.trim() || undefined, audience },
    });
    setBusy(false);
    if (!r.ok) return setError(r.data.message ?? 'Couldn’t share your story. Please try again.');
    close();
    onPosted();
  }

  return (
    <>
      <div className="story-wrapper" role="button" tabIndex={0} aria-label="Add to your story" onClick={() => setOpen(true)} onKeyDown={(e) => e.key === 'Enter' && setOpen(true)}>
        <div className="story-ring user-story-ring">
          <div className="story-avatar">
            {avatar ? <img src={avatar} alt="" className="story-avatar-img" /> : <span aria-hidden="true">👤</span>}
          </div>
          <div className="user-add-story-badge">+</div>
        </div>
        <span className="story-username">Your story</span>
      </div>

      <dialog ref={ref} className={ui.dialog} onClose={close} aria-labelledby="story-h">
        <div className={ui.dialogBody}>
          <h2 id="story-h" className={ui.dialogTitle}>Add to your story</h2>
          <label className={ui.field}>
            Photo or video
            <input type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime" onChange={(e) => setFile(e.target.files?.[0] ?? null)} disabled={busy} />
            <small>Stories disappear from the tray after 24 hours. You can find them later in Settings → Archiving.</small>
          </label>
          <label className={ui.field}>
            Caption (optional)
            <input className={ui.input} value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={300} disabled={busy} />
          </label>
          <fieldset className={ui.field} style={{ border: 0, padding: 0, margin: 0 }}>
            <legend style={{ marginBottom: 6 }}>Who can see it</legend>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 500 }}>
              <input type="radio" name="story-audience" checked={audience === 'everyone'} onChange={() => setAudience('everyone')} disabled={busy} />
              Your followers
            </label>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 500 }}>
              <input type="radio" name="story-audience" checked={audience === 'close_friends'} onChange={() => setAudience('close_friends')} disabled={busy} />
              Close friends only
            </label>
            <small>
              Choose your close friends in <Link href="/settings/close-friends">Settings → Close friends</Link>.
            </small>
          </fieldset>
          {busy && <p className={ui.text} role="status">Uploading… {Math.round(progress * 100)}%</p>}
          {error && <p className={ui.error} role="alert">{error}</p>}
          <div className={ui.actions}>
            <button type="button" className={ui.primary} onClick={share} disabled={busy || !file}>
              {busy ? 'Sharing…' : 'Share story'}
            </button>
            <button type="button" className={ui.secondary} onClick={close} disabled={busy}>
              Cancel
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
