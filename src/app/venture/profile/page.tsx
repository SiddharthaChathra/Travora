'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/lib/api-client';
import PhotoPicker, { type Photo } from '@/components/forms/PhotoPicker';
import OfferingsManager from './OfferingsManager';
import { AMENITIES, DAYS, DAY_LABELS, PRICE_RANGE_LABELS, type Day, type OpeningHours } from '@/lib/business';
import ui from '../ui.module.css';

interface Details {
  description: string;
  priceRange: number | null;
  openingHours: OpeningHours;
  amenities: string[];
  whatsapp: string;
  photos: Photo[];
  destinations: string[];
}

export default function BusinessProfilePage() {
  const { user } = useAuth();
  const kind = user?.businessProfile?.businessType ?? 'hotel';
  const [details, setDetails] = useState<Details | null>(null);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiFetch<{ details: Details }>('/api/business/details').then((r) => {
      if (!cancelled && r.ok) setDetails(r.data.details);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!user || !details) return <div className={ui.page}><p className={ui.muted}>Loading…</p></div>;

  const set = <K extends keyof Details>(k: K, v: Details[K]) => {
    setDetails({ ...details, [k]: v });
    setStatus(null);
  };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!details) return;
    setSaving(true);
    const r = await apiFetch('/api/business/details', {
      method: 'PATCH',
      json: { ...details, destinations: kind === 'agency' ? details.destinations.map((x) => x.trim()).filter((x) => x.length >= 2) : undefined },
    });
    setSaving(false);
    setStatus(r.ok ? { ok: true, text: 'Saved. Travellers see this on your profile now.' } : { ok: false, text: r.data.message || 'Could not save.' });
  }

  return (
    <div className={ui.page}>
      <div className={ui.pageHead}>
        <div>
          <h1 className={ui.title}>Your profile</h1>
          <p className={ui.subtitle}>What travellers see on your page. Name, registration and location are under Business details.</p>
        </div>
        <Link href={`/u/${user.username}`} className={ui.secondary}>
          View public page
        </Link>
      </div>

      <form className={ui.card} onSubmit={save} noValidate>
        <h2 className={ui.cardTitle}>About</h2>
        <label className={ui.field}>
          Description <small>({details.description.length}/1000)</small>
          <textarea className={ui.textarea} value={details.description} maxLength={1000} onChange={(e) => set('description', e.target.value)} placeholder="What makes your place special? What should travellers know?" />
        </label>
        <div className={ui.fieldRow}>
          <label className={ui.field}>
            Price range
            <select className={ui.select} value={details.priceRange ?? ''} onChange={(e) => set('priceRange', e.target.value ? Number(e.target.value) : null)}>
              <option value="">Not set</option>
              {[1, 2, 3, 4].map((n) => (
                <option key={n} value={n}>
                  {PRICE_RANGE_LABELS[n]}
                </option>
              ))}
            </select>
          </label>
          <label className={ui.field}>
            WhatsApp number <small>(optional)</small>
            <input className={ui.input} type="tel" inputMode="tel" value={details.whatsapp} onChange={(e) => set('whatsapp', e.target.value)} placeholder="+91 98450 00000" />
          </label>
        </div>

        <fieldset style={{ border: 0, padding: 0, margin: 0, display: 'grid', gap: 10 }}>
          <legend className={ui.field} style={{ marginBottom: 6 }}>
            Opening hours <small>(leave a day empty if closed)</small>
          </legend>
          <HoursEditor hours={details.openingHours} onChange={(h) => set('openingHours', h)} />
        </fieldset>

        <fieldset style={{ border: 0, padding: 0, margin: 0, display: 'grid', gap: 10 }}>
          <legend className={ui.field} style={{ marginBottom: 6 }}>Amenities</legend>
          <div className={ui.chips}>
            {AMENITIES[kind].map((a) => {
              const on = details.amenities.includes(a);
              return (
                <button key={a} type="button" className={`${ui.chip} ${on ? ui.chipOn : ''}`} aria-pressed={on} onClick={() => set('amenities', on ? details.amenities.filter((x) => x !== a) : [...details.amenities, a])}>
                  {on ? '✓ ' : ''}
                  {a}
                </button>
              );
            })}
          </div>
        </fieldset>

        {kind === 'agency' && (
          <label className={ui.field}>
            Destinations you run trips to <small>(comma-separated, up to 20; helps the AI trip planner suggest you)</small>
            <input
              className={ui.input}
              value={details.destinations.join(', ')}
              onChange={(e) => set('destinations', e.target.value.split(',').map((x) => x.trimStart()).slice(0, 20))}
              onBlur={() => set('destinations', details.destinations.map((x) => x.trim()).filter((x) => x.length >= 2))}
              placeholder="e.g. Coorg, Mysuru, Wayanad"
            />
          </label>
        )}

        <div className={ui.field}>
          Photos
          <PhotoPicker photos={details.photos} onChange={(p) => set('photos', p)} max={12} />
        </div>

        {status && (
          <p className={status.ok ? ui.ok : ui.error} role="status">
            {status.text}
          </p>
        )}
        <div className={ui.actions}>
          <button type="submit" className={ui.primary} disabled={saving}>
            {saving ? 'Saving…' : 'Save profile'}
          </button>
        </div>
      </form>

      <OfferingsManager businessType={kind} />
    </div>
  );
}

function HoursEditor({ hours, onChange }: { hours: OpeningHours; onChange: (h: OpeningHours) => void }) {
  const setDay = (d: Day, v: [string, string][]) => onChange({ ...hours, [d]: v });
  const firstOpen = DAYS.find((d) => (hours[d] ?? []).length > 0);
  const copyToAll = () => {
    if (!firstOpen) return;
    onChange(Object.fromEntries(DAYS.map((x) => [x, (hours[firstOpen] ?? []).map(([o, c]) => [o, c] as [string, string])])) as OpeningHours);
  };
  const time = { width: 104, minHeight: 42, padding: '6px 8px', fontSize: 15 } as const;
  return (
    <div style={{ display: 'grid', gap: 6 }}>
      {DAYS.map((d) => {
        const intervals = hours[d] ?? [];
        const open = intervals.length > 0;
        return (
          <div key={d} style={{ display: 'grid', gridTemplateColumns: '78px 1fr', alignItems: 'center', gap: 8, minHeight: 44 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, fontSize: 14 }}>
              <input type="checkbox" checked={open} onChange={(e) => setDay(d, e.target.checked ? [['09:00', '21:00']] : [])} style={{ width: 20, height: 20 }} />
              {DAY_LABELS[d]}
            </label>
            {open ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {intervals.map(([o, c], i) => (
                  <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <input className={ui.input} style={time} type="time" aria-label={`${DAY_LABELS[d]} opens`} value={o} onChange={(e) => setDay(d, intervals.map((x, j) => (j === i ? [e.target.value, x[1]] : x)))} />
                    –
                    <input className={ui.input} style={time} type="time" aria-label={`${DAY_LABELS[d]} closes`} value={c} onChange={(e) => setDay(d, intervals.map((x, j) => (j === i ? [x[0], e.target.value] : x)))} />
                  </span>
                ))}
              </div>
            ) : (
              <span className={ui.muted}>Closed</span>
            )}
          </div>
        );
      })}
      {firstOpen && (
        <button type="button" className={ui.ghost} style={{ justifySelf: 'start', paddingLeft: 0 }} onClick={copyToAll}>
          Use {DAY_LABELS[firstOpen]}’s hours every day
        </button>
      )}
    </div>
  );
}
