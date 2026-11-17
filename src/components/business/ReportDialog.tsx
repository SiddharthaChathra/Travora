'use client';

import { useState } from 'react';
import { apiFetch } from '@/lib/api-client';
import { useDialog } from './useDialog';
import ui from '@/app/venture/ui.module.css';

const REASONS: [string, string][] = [
  ['fake', 'Fake or paid review'],
  ['spam', 'Spam or advertising'],
  ['offensive', 'Offensive or hateful'],
  ['harassment', 'Harassment or personal attack'],
  ['misleading', 'Misleading information'],
  ['other', 'Something else'],
];

/** Report a review, post, comment or account to Travora's moderators. */
export default function ReportDialog({
  target,
  onClose,
}: {
  target: { type: 'review' | 'post' | 'comment' | 'user'; id: string; label: string } | null;
  onClose: () => void;
}) {
  const ref = useDialog(!!target);
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    onClose();
    setReason('');
    setDetails('');
    setState('idle');
    setError(null);
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!target) return;
    setState('sending');
    const r = await apiFetch('/api/reports', { method: 'POST', json: { targetType: target.type, targetId: target.id, reason, details: details || undefined } });
    if (r.ok) setState('sent');
    else {
      setState('idle');
      setError(r.data.message || 'Could not send the report.');
    }
  }

  return (
    <dialog ref={ref} className={ui.dialog} onClose={close} aria-labelledby="report-title">
      {state === 'sent' ? (
        <div className={ui.dialogBody}>
          <h2 id="report-title" className={ui.dialogTitle}>Thanks for reporting</h2>
          <p className={ui.text}>Our team will review it. The person you reported won’t know it was you.</p>
          <div className={ui.actions} style={{ justifyContent: 'flex-end' }}>
            <button type="button" className={ui.primary} onClick={close}>Done</button>
          </div>
        </div>
      ) : (
        <form className={ui.dialogBody} onSubmit={submit}>
          <h2 id="report-title" className={ui.dialogTitle}>Report {target?.label ?? ''}</h2>
          <fieldset style={{ border: 0, margin: 0, padding: 0, display: 'grid', gap: 8 }}>
            <legend className={ui.field} style={{ marginBottom: 6 }}>What’s wrong?</legend>
            {REASONS.map(([value, label]) => (
              <label key={value} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 15, minHeight: 36 }}>
                <input type="radio" name="report-reason" value={value} checked={reason === value} onChange={() => setReason(value)} style={{ width: 20, height: 20 }} />
                {label}
              </label>
            ))}
          </fieldset>
          <label className={ui.field}>
            More details <small>(optional)</small>
            <textarea className={ui.textarea} value={details} maxLength={500} onChange={(e) => setDetails(e.target.value)} />
          </label>
          {error && <p className={ui.error} role="alert">{error}</p>}
          <div className={ui.actions} style={{ justifyContent: 'flex-end' }}>
            <button type="button" className={ui.secondary} onClick={close}>Cancel</button>
            <button type="submit" className={ui.primary} disabled={!reason || state === 'sending'}>{state === 'sending' ? 'Sending…' : 'Send report'}</button>
          </div>
        </form>
      )}
    </dialog>
  );
}
