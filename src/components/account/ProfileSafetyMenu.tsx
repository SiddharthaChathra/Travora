'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch } from '@/lib/api-client';
import ReportDialog from '@/components/business/ReportDialog';
import { useDialog } from '@/components/business/useDialog';
import ui from '@/app/venture/ui.module.css';

type ListKind = 'mute_posts' | 'mute_stories' | 'restrict' | 'close_friend' | 'hide_story';

/** Per-person options; nobody is told when you change them. */
const LIST_ITEMS: { kind: ListKind; on: string; off: string; done: [string, string] }[] = [
  { kind: 'mute_posts', on: 'Mute posts', off: 'Unmute posts', done: ['Their posts won’t appear in your feed.', 'Their posts will show in your feed again.'] },
  { kind: 'mute_stories', on: 'Mute stories', off: 'Unmute stories', done: ['Their stories won’t appear in your tray.', 'Their stories will show again.'] },
  { kind: 'restrict', on: 'Restrict', off: 'Unrestrict', done: ['Their new comments on your posts are only visible to them and you, and they can’t notify you.', 'They’re no longer restricted.'] },
  { kind: 'hide_story', on: 'Hide your story from them', off: 'Show your story to them', done: ['They won’t see your stories.', 'They can see your stories again.'] },
  { kind: 'close_friend', on: 'Add to close friends', off: 'Remove from close friends', done: ['Added to your close friends.', 'Removed from your close friends.'] },
];

const slug = (k: ListKind) => k.replace(/_/g, '-');

/** "More" on someone else's profile: mute, restrict, story options, block or report. */
export default function ProfileSafetyMenu({ userId, username, className }: { userId: string; username: string; className?: string }) {
  const router = useRouter();
  const [menu, setMenu] = useState(false);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [report, setReport] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [lists, setLists] = useState<Set<ListKind> | null>(null);
  const menuRef = useDialog(menu);
  const blockRef = useDialog(confirmBlock);

  async function openMenu() {
    setMenu(true);
    setStatus('');
    setError('');
    const r = await apiFetch<{ lists: ListKind[] }>(`/api/user/lists?username=${encodeURIComponent(username)}`);
    setLists(new Set(r.ok ? r.data.lists : []));
  }

  async function toggle(kind: ListKind, isOn: boolean) {
    setBusy(true);
    setError('');
    setStatus('');
    const r = isOn
      ? await apiFetch(`/api/user/lists/${slug(kind)}?username=${encodeURIComponent(username)}`, { method: 'DELETE' })
      : await apiFetch(`/api/user/lists/${slug(kind)}`, { method: 'POST', json: { username } });
    setBusy(false);
    if (!r.ok) return setError(r.data.message ?? 'Couldn’t update that. Please try again.');
    setLists((prev) => {
      const next = new Set(prev);
      if (isOn) next.delete(kind);
      else next.add(kind);
      return next;
    });
    const item = LIST_ITEMS.find((i) => i.kind === kind)!;
    setStatus(isOn ? item.done[1] : item.done[0]);
  }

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
      <button type="button" className={className} onClick={openMenu} aria-haspopup="dialog">
        More
      </button>

      <dialog ref={menuRef} className={ui.dialog} onClose={() => setMenu(false)} aria-labelledby="more-h">
        <div className={ui.dialogBody}>
          <h2 id="more-h" className={ui.dialogTitle}>@{username}</h2>
          {lists === null ? (
            <p className={ui.text} role="status">Loading…</p>
          ) : (
            LIST_ITEMS.map((item) => {
              const isOn = lists.has(item.kind);
              return (
                <button key={item.kind} type="button" className={ui.secondary} onClick={() => toggle(item.kind, isOn)} disabled={busy} aria-pressed={isOn}>
                  {isOn ? item.off : item.on}
                </button>
              );
            })
          )}
          {status && <p className={ui.text} role="status">{status} They aren’t told.</p>}
          {error && !confirmBlock && <p className={ui.error} role="alert">{error}</p>}
          <button type="button" className={ui.danger} onClick={() => { setMenu(false); setConfirmBlock(true); }}>
            Block
          </button>
          <button type="button" className={ui.secondary} onClick={() => { setMenu(false); setReport(true); }}>
            Report account
          </button>
          <button type="button" className={ui.ghost} onClick={() => setMenu(false)}>
            Close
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
