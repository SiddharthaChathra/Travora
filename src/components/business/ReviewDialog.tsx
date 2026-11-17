'use client';

import { useState } from 'react';
import { apiFetch } from '@/lib/api-client';
import PhotoPicker, { type Photo } from '@/components/forms/PhotoPicker';
import { useDialog } from './useDialog';
import styles from './business.module.css';
import ui from '@/app/venture/ui.module.css';

export interface MyReview {
  id: string;
  rating: number;
  text: string;
  photos: Photo[];
  visitedOn: string | null;
}

const LABELS = ['', 'Terrible', 'Poor', 'Okay', 'Good', 'Excellent'];

/** Write or edit the viewer's single review of a business. */
export default function ReviewDialog({
  open,
  onClose,
  onSaved,
  username,
  businessName,
  existing,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  username: string;
  businessName: string;
  existing: MyReview | null;
}) {
  const ref = useDialog(open);
  const [rating, setRating] = useState(existing?.rating ?? 0);
  const [text, setText] = useState(existing?.text ?? '');
  const [photos, setPhotos] = useState<Photo[]>(existing?.photos ?? []);
  const [visitedOn, setVisitedOn] = useState(existing?.visitedOn ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!rating) return setError('Choose a star rating.');
    setSaving(true);
    setError(null);
    const r = await apiFetch(`/api/users/${username}/reviews`, { method: 'POST', json: { rating, text, photos, visitedOn: visitedOn || null } });
    setSaving(false);
    if (!r.ok) {
      const first = r.data.details && Object.values(r.data.details)[0]?.[0];
      return setError(first || r.data.message || 'Could not save your review.');
    }
    onSaved();
    onClose();
  }

  async function remove() {
    if (!existing || !confirm('Delete your review?')) return;
    const r = await apiFetch(`/api/reviews/${existing.id}`, { method: 'DELETE' });
    if (r.ok) {
      onSaved();
      onClose();
    }
  }

  return (
    <dialog ref={ref} className={ui.dialog} onClose={onClose} aria-labelledby="review-title">
      <form className={ui.dialogBody} onSubmit={submit} noValidate>
        <h2 id="review-title" className={ui.dialogTitle}>{existing ? 'Edit your review' : `Review ${businessName}`}</h2>
        <fieldset style={{ border: 0, margin: 0, padding: 0 }}>
          <legend className={ui.field}>Your rating {rating ? `· ${LABELS[rating]}` : ''}</legend>
          <div className={styles.starPicker} role="radiogroup" aria-label="Star rating">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={rating === n}
                aria-label={`${n} star${n === 1 ? '' : 's'} – ${LABELS[n]}`}
                className={`${styles.starBtn} ${n <= rating ? styles.starOn : ''}`}
                onClick={() => setRating(n)}
              >
                ★
              </button>
            ))}
          </div>
        </fieldset>
        <label className={ui.field}>
          Your review <small>({text.trim().length}/2000, at least 10)</small>
          <textarea className={ui.textarea} value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} placeholder="What was great? What could be better? Tips for other travellers?" />
        </label>
        <label className={ui.field}>
          When did you visit? <small>(optional)</small>
          <input className={ui.input} type="date" max={new Date().toISOString().slice(0, 10)} value={visitedOn} onChange={(e) => setVisitedOn(e.target.value)} />
        </label>
        <div className={ui.field}>
          Photos <small>(optional)</small>
          <PhotoPicker photos={photos} onChange={setPhotos} max={4} />
        </div>
        <p className={ui.muted}>
          One review per business; you can edit it any time. Reviews show “Verified visit” when this business has marked an enquiry from you as completed.
        </p>
        {error && <p className={ui.error} role="alert">{error}</p>}
        <div className={ui.actions} style={{ justifyContent: 'space-between' }}>
          {existing ? (
            <button type="button" className={ui.danger} onClick={remove}>Delete review</button>
          ) : (
            <span />
          )}
          <div className={ui.actions}>
            <button type="button" className={ui.secondary} onClick={onClose}>Cancel</button>
            <button type="submit" className={ui.primary} disabled={saving}>{saving ? 'Saving…' : existing ? 'Save changes' : 'Post review'}</button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
