'use client';

import { useRef, useState } from 'react';
import { uploadMedia } from '@/lib/upload-client';
import ui from '@/app/venture/ui.module.css';

export interface Photo {
  url: string;
  type: 'image';
  width?: number;
  height?: number;
}

/**
 * Pick and upload photos (checked, re-encoded and EXIF-stripped by the server), show
 * thumbnails, remove them. Images only.
 */
export default function PhotoPicker({ photos, onChange, max, label = 'Add photo' }: { photos: Photo[]; onChange: (p: Photo[]) => void; max: number; label?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function pick(files: FileList | null) {
    if (!files?.length) return;
    const chosen = [...files].slice(0, max - photos.length);
    if (chosen.some((f) => !f.type.startsWith('image/'))) {
      setError('Please choose photos (JPG, PNG, WebP or HEIC).');
      return;
    }
    setError(null);
    setProgress(0);
    const result = await uploadMedia(chosen, setProgress);
    setProgress(null);
    if (input.current) input.current.value = '';
    if (!result.ok) {
      setError(result.message);
      return;
    }
    onChange([...photos, ...result.media.filter((m) => m.type === 'image').map((m) => ({ url: m.url, type: 'image' as const, width: m.width, height: m.height }))]);
  }

  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <div className={ui.thumbs}>
        {photos.map((p, i) => (
          <div key={p.url} className={ui.thumb}>
            <img src={p.url} alt={`Photo ${i + 1}`} />
            <button type="button" className={ui.thumbRemove} aria-label={`Remove photo ${i + 1}`} onClick={() => onChange(photos.filter((x) => x.url !== p.url))}>
              ×
            </button>
          </div>
        ))}
        {photos.length < max && (
          <button type="button" className={ui.addThumb} onClick={() => input.current?.click()} disabled={progress !== null}>
            {progress !== null ? `${Math.round(progress * 100)}%` : `+ ${label}`}
          </button>
        )}
      </div>
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => pick(e.target.files)} />
      <p className={ui.muted}>
        {photos.length}/{max} photos. Location data is removed from photos automatically.
      </p>
      {error && (
        <p className={ui.error} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
