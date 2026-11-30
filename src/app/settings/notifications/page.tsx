'use client';

import { Loading, Note, SettingsShell, StatusLine, ToggleRow, usePrefs } from '@/components/settings/kit';
import type { Prefs } from '@/lib/settings-prefs';

const ROWS: [keyof Prefs['notify'], string, string][] = [
  ['follows', 'Followers', 'New followers, follow requests and accepted requests.'],
  ['likes', 'Likes', 'When someone likes your post.'],
  ['comments', 'Comments', 'When someone comments on your post.'],
  ['mentions', 'Mentions', 'When someone @mentions you in a post or comment.'],
  ['messages', 'Messages', 'When someone sends you a direct message. Unread counts still show in Messages.'],
  ['business', 'Business activity', 'Enquiries, reviews and replies to them.'],
];

/** Which in-app notifications you get. Checked by the server before a notification is created. */
export default function NotificationsSettingsPage() {
  const { prefs, save, status } = usePrefs();
  return (
    <SettingsShell title="Notifications" subtitle="Choose what shows up in your notifications">
      {!prefs ? (
        <Loading />
      ) : (
        ROWS.map(([key, label, help]) => (
          <ToggleRow key={key} label={label} help={help} checked={prefs.notify[key]} onChange={(v) => save({ notify: { ...prefs.notify, [key]: v } }, v ? `${label} turned on.` : `${label} turned off.`)} />
        ))
      )}
      <StatusLine ok={status.ok} text={status.text} />
      <Note>Travora shows notifications inside the app (the bell). It doesn’t send push notifications or emails yet. Account messages such as verification results are always shown.</Note>
    </SettingsShell>
  );
}
