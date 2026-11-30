'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch } from '@/lib/api-client';
import ReportDialog from '@/components/business/ReportDialog';
import { useDialog } from '@/components/business/useDialog';
import ui from '@/app/venture/ui.module.css';

/** "More" on someone else's profile: block or report the account. */
export default function ProfileSafetyMenu({ userId, username, className }: { userId: string; username: string; className?: string }) {
  const router = useRouter();
  const [menu, setMenu] = useState(false);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [report, setReport] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const menuRef = useDialog(menu);
  const blockRef = useDialog(confirmBlock);

  async function block() {
    setBusy(true);
    setError('');
    const r = await apiFetch(`/api/users/${encodeURIComponent(username)}/block`, { method: 'POST' });
    setBusy(false);
    if (!r.ok) return setError(r.data.message ?? 'Couldn’t block this account. Please try again.');
    setConfirmBlock(false);
    router.push('/settings/blocked');
  }

  return (
    <>
      <button type="button" className={className} onClick={() => setMenu(true)} aria-haspopup="dialog">
        More
      </button>

      <dialog ref={menuRef} className={ui.dialog} onClose={() => setMenu(false)} aria-labelledby="more-h">
        <div className={ui.dialogBody}>
          <h2 id="more-h" className={ui.dialogTitle}>@{username}</h2>
          <button type="button" className={ui.danger} onClick={() => { setMenu(false); setConfirmBlock(true); }}>
            Block
          </button>
          <button type="button" className={ui.secondary} onClick={() => { setMenu(false); setReport(true); }}>
            Report account
          </button>
          <button type="button" className={ui.ghost} onClick={() => setMenu(false)}>
            Cancel
          </button>
        </div>
      </dialog>

      <dialog ref={blockRef} className={ui.dialog} onClose={() => setConfirmBlock(false)} aria-labelledby="block-h">
        <div className={ui.dialogBody}>
          <h2 id="block-h" className={ui.dialogTitle}>Block @{username}?</h2>
          <p className={ui.text}>
            You won’t see each other’s profile, posts or stories, and they can’t message, follow, comment on, review or enquire with you. Any follow between you is removed.
            They aren’t told. You can unblock them in Settings → Blocked accounts.
          </p>
          {error && <p className={ui.error} role="alert">{error}</p>}
          <div className={ui.actions}>
            <button type="button" className={ui.danger} onClick={block} disabled={busy}>
              {busy ? 'Blocking…' : 'Block'}
            </button>
            <button type="button" className={ui.secondary} onClick={() => setConfirmBlock(false)} disabled={busy}>
              Cancel
            </button>
          </div>
        </div>
      </dialog>

      <ReportDialog target={report ? { type: 'user', id: userId, label: `@${username}` } : null} onClose={() => setReport(false)} />
    </>
  );
}
