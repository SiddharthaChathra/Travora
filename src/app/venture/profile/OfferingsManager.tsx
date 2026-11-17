'use client';

import { useEffect, useRef, useState } from 'react';
import { apiFetch } from '@/lib/api-client';
import PhotoPicker, { type Photo } from '@/components/forms/PhotoPicker';
import { OFFERINGS_FOR, OFFERING_KIND_LABEL, formatPrice, type OfferingKind } from '@/lib/business';
import type { BusinessKind } from '@/lib/account-types';
import ui from '../ui.module.css';

export interface Offering {
  id: string;
  kind: OfferingKind;
  title: string;
  description: string;
  priceFrom: number | null;
  priceTo: number | null;
  priceUnit: string | null;
  durationDays: number | null;
  photos: Photo[];
  isActive: boolean;
}

type Draft = Omit<Offering, 'id'> & { id?: string };
const blank = (kind: OfferingKind, unit: string): Draft => ({
  kind, title: '', description: '', priceFrom: null, priceTo: null, priceUnit: unit, durationDays: null, photos: [], isActive: true,
});

/** Packages (agencies), rooms (hotels) or menu (restaurants), plus services. */
export default function OfferingsManager({ businessType }: { businessType: BusinessKind }) {
  const cfg = OFFERINGS_FOR[businessType];
  const [items, setItems] = useState<Offering[] | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    let cancelled = false;
    apiFetch<{ offerings: Offering[] }>('/api/business/offerings').then((r) => {
      if (!cancelled && r.ok) setItems(r.data.offerings);
    });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (draft && !d.open) d.showModal();
    if (!draft && d.open) d.close();
  }, [draft]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!draft) return;
    setSaving(true);
    setError(null);
    const { id, ...body } = draft;
    const r = await apiFetch(id ? `/api/business/offerings/${id}` : '/api/business/offerings', { method: id ? 'PUT' : 'POST', json: body });
    setSaving(false);
    if (!r.ok) {
      const first = r.data.details && Object.values(r.data.details)[0]?.[0];
      setError(first || r.data.message || 'Could not save.');
      return;
    }
    setDraft(null);
    setReloadKey((k) => k + 1);
  }

  async function remove(o: Offering) {
    if (!confirm(`Delete “${o.title}”? This can’t be undone.`)) return;
    const r = await apiFetch(`/api/business/offerings/${o.id}`, { method: 'DELETE' });
    if (r.ok) setReloadKey((k) => k + 1);
  }

  const num = (v: string) => (v === '' ? null : Number(v));

  return (
    <section className={ui.card} aria-labelledby="offerings-title">
      <div className={ui.cardHead}>
        <h2 id="offerings-title" className={ui.cardTitle}>
          {cfg.heading} and services
        </h2>
        <button type="button" className={ui.primary} onClick={() => setDraft(blank(cfg.kinds[0], cfg.unit))}>
          + Add {cfg.noun}
        </button>
      </div>
      {items === null ? (
        <p className={ui.muted}>Loading…</p>
      ) : items.length === 0 ? (
        <div className={ui.empty}>
          <strong>Nothing listed yet</strong>
          Add your first {cfg.noun} with a price so travellers know what to expect.
        </div>
      ) : (
        <ul className={ui.list}>
          {items.map((o) => (
            <li key={o.id} className={ui.row}>
              <div className={ui.rowHead}>
                <div style={{ display: 'flex', gap: 12, minWidth: 0 }}>
                  {o.photos[0] && <img src={o.photos[0].url} alt="" style={{ width: 56, height: 56, borderRadius: 10, objectFit: 'cover', flex: 'none' }} />}
                  <div style={{ minWidth: 0 }}>
                    <p className={ui.rowTitle}>{o.title}</p>
                    <div className={ui.meta}>
                      <span>{OFFERING_KIND_LABEL[o.kind]}</span>
                      {formatPrice(o.priceFrom, o.priceTo, o.priceUnit) && <span>{formatPrice(o.priceFrom, o.priceTo, o.priceUnit)}</span>}
                      {o.durationDays && <span>{o.durationDays} days</span>}
                      {!o.isActive && <span className={`${ui.pill} ${ui.pillOff}`}>Hidden</span>}
                    </div>
                  </div>
                </div>
                <div className={ui.actions}>
                  <button type="button" className={ui.secondary} onClick={() => setDraft({ ...o })}>
                    Edit
                  </button>
                  <button type="button" className={ui.danger} onClick={() => remove(o)} aria-label={`Delete ${o.title}`}>
                    Delete
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <dialog ref={dialog} className={ui.dialog} onClose={() => setDraft(null)} aria-labelledby="offering-dialog-title">
        {draft && (
          <form className={ui.dialogBody} onSubmit={save} noValidate>
            <h3 id="offering-dialog-title" className={ui.dialogTitle}>
              {draft.id ? 'Edit' : 'Add'} {OFFERING_KIND_LABEL[draft.kind].toLowerCase()}
            </h3>
            <label className={ui.field}>
              Type
              <select className={ui.select} value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value as OfferingKind })}>
                {cfg.kinds.map((k) => (
                  <option key={k} value={k}>
                    {OFFERING_KIND_LABEL[k]}
                  </option>
                ))}
              </select>
            </label>
            <label className={ui.field}>
              Name
              <input className={ui.input} value={draft.title} maxLength={120} onChange={(e) => setDraft({ ...draft, title: e.target.value })} required />
            </label>
            <label className={ui.field}>
              Description <small>(optional)</small>
              <textarea className={ui.textarea} value={draft.description} maxLength={1500} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
            </label>
            <div className={ui.fieldRow}>
              <label className={ui.field}>
                Price from (₹)
                <input className={ui.input} type="number" inputMode="decimal" min={0} value={draft.priceFrom ?? ''} onChange={(e) => setDraft({ ...draft, priceFrom: num(e.target.value) })} />
              </label>
              <label className={ui.field}>
                Up to (₹) <small>(optional)</small>
                <input className={ui.input} type="number" inputMode="decimal" min={0} value={draft.priceTo ?? ''} onChange={(e) => setDraft({ ...draft, priceTo: num(e.target.value) })} />
              </label>
              <label className={ui.field}>
                Per
                <input className={ui.input} value={draft.priceUnit ?? ''} maxLength={30} onChange={(e) => setDraft({ ...draft, priceUnit: e.target.value })} placeholder={cfg.unit} />
              </label>
            </div>
            {draft.kind === 'package' && (
              <label className={ui.field}>
                Duration (days)
                <input className={ui.input} type="number" inputMode="numeric" min={1} max={60} value={draft.durationDays ?? ''} onChange={(e) => setDraft({ ...draft, durationDays: num(e.target.value) })} />
              </label>
            )}
            <div className={ui.field}>
              Photos
              <PhotoPicker photos={draft.photos} onChange={(p) => setDraft({ ...draft, photos: p })} max={6} />
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, fontWeight: 600 }}>
              <input type="checkbox" checked={draft.isActive} onChange={(e) => setDraft({ ...draft, isActive: e.target.checked })} style={{ width: 20, height: 20 }} />
              Show on my profile
            </label>
            {error && (
              <p className={ui.error} role="alert">
                {error}
              </p>
            )}
            <div className={ui.actions} style={{ justifyContent: 'flex-end' }}>
              <button type="button" className={ui.secondary} onClick={() => setDraft(null)}>
                Cancel
              </button>
              <button type="submit" className={ui.primary} disabled={saving}>
                {saving ? 'Saving…' : 'Save'}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </section>
  );
}
