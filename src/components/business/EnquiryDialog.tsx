'use client';

import { useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api-client';
import { useDialog } from './useDialog';
import ui from '@/app/venture/ui.module.css';

export interface EnquiryTarget {
  offeringId?: string | null;
  offerId?: string | null;
  /** Shown as "About: …" */
  about?: string | null;
}

const today = () => new Date().toISOString().slice(0, 10);

/** Send an enquiry to a business. Lodging asks for nights; everything asks for party size. */
export default function EnquiryDialog({
  open,
  onClose,
  username,
  businessName,
  businessType,
  target,
}: {
  open: boolean;
  onClose: () => void;
  username: string;
  businessName: string;
  businessType: 'agency' | 'hotel' | 'restaurant';
  target: EnquiryTarget;
}) {
  const ref = useDialog(open);
  const [form, setForm] = useState({ travelDate: '', nights: '', adults: 2, children: 0, message: '', contactPhone: '' });
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSending(true);
    setError(null);
    const r = await apiFetch(`/api/users/${username}/enquiries`, {
      method: 'POST',
      json: {
        offeringId: target.offeringId ?? null,
        offerId: target.offerId ?? null,
        travelDate: form.travelDate || null,
        nights: businessType === 'hotel' && form.nights ? Number(form.nights) : null,
        adults: form.adults,
        children: form.children,
        message: form.message,
        contactPhone: form.contactPhone || undefined,
      },
    });
    setSending(false);
    if (!r.ok) {
      const first = r.data.details && Object.values(r.data.details)[0]?.[0];
      return setError(first || r.data.message || 'Could not send your enquiry.');
    }
    setSent(true);
  }

  const close = () => {
    onClose();
    setSent(false);
    setError(null);
  };

  return (
    <dialog ref={ref} className={ui.dialog} onClose={close} aria-labelledby="enquiry-title">
      {sent ? (
        <div className={ui.dialogBody}>
          <h2 id="enquiry-title" className={ui.dialogTitle}>Enquiry sent</h2>
          <p className={ui.text}>{businessName} has been notified. Their reply will appear in your notifications and under My enquiries.</p>
          <div className={ui.actions} style={{ justifyContent: 'flex-end' }}>
            <Link href="/enquiries" className={ui.secondary}>My enquiries</Link>
            <button type="button" className={ui.primary} onClick={close}>Done</button>
          </div>
        </div>
      ) : (
        <form className={ui.dialogBody} onSubmit={submit} noValidate>
          <h2 id="enquiry-title" className={ui.dialogTitle}>Enquire with {businessName}</h2>
          {target.about && <p className={ui.muted}>About: {target.about}</p>}
          <div className={ui.fieldRow}>
            <label className={ui.field}>
              {businessType === 'restaurant' ? 'Date' : 'Travel date'} <small>(optional)</small>
              <input className={ui.input} type="date" min={today()} value={form.travelDate} onChange={(e) => setForm({ ...form, travelDate: e.target.value })} />
            </label>
            {businessType === 'hotel' && (
              <label className={ui.field}>
                Nights <small>(optional)</small>
                <input className={ui.input} type="number" inputMode="numeric" min={1} max={60} value={form.nights} onChange={(e) => setForm({ ...form, nights: e.target.value })} />
              </label>
            )}
          </div>
          <div className={ui.fieldRow}>
            <label className={ui.field}>
              Adults
              <input className={ui.input} type="number" inputMode="numeric" min={1} max={50} value={form.adults} onChange={(e) => setForm({ ...form, adults: Math.max(1, Number(e.target.value) || 1) })} />
            </label>
            <label className={ui.field}>
              Children
              <input className={ui.input} type="number" inputMode="numeric" min={0} max={50} value={form.children} onChange={(e) => setForm({ ...form, children: Math.max(0, Number(e.target.value) || 0) })} />
            </label>
          </div>
          <label className={ui.field}>
            Message
            <textarea className={ui.textarea} value={form.message} maxLength={1000} onChange={(e) => setForm({ ...form, message: e.target.value })} placeholder="Hi! Is a sea-view room available for these dates? We’re arriving around 3 pm." />
          </label>
          <label className={ui.field}>
            Phone <small>(optional, shared only with this business)</small>
            <input className={ui.input} type="tel" inputMode="tel" value={form.contactPhone} onChange={(e) => setForm({ ...form, contactPhone: e.target.value })} />
          </label>
          {error && <p className={ui.error} role="alert">{error}</p>}
          <div className={ui.actions} style={{ justifyContent: 'flex-end' }}>
            <button type="button" className={ui.secondary} onClick={close}>Cancel</button>
            <button type="submit" className={ui.primary} disabled={sending || !form.message.trim()}>
              {sending ? 'Sending…' : 'Send enquiry'}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
