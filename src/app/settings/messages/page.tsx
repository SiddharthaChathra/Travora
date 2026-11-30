'use client';

import { ChoiceGroup, Loading, Note, SettingsShell, StatusLine, usePrefs } from '@/components/settings/kit';
import type { Prefs } from '@/lib/settings-prefs';

const LABEL: Record<Prefs['messagesFrom'], string> = {
  everyone: 'Everyone',
  following: 'Only people you follow',
};

/** Who can start a conversation with you. Enforced by the server. */
export default function MessagesSettingsPage() {
  const { prefs, save, status } = usePrefs();
  return (
    <SettingsShell title="Messages" subtitle="Choose who can start a conversation with you">
      {!prefs ? (
        <Loading />
      ) : (
        <ChoiceGroup
          legend="Who can message you"
          name="messagesFrom"
          value={prefs.messagesFrom}
          options={Object.entries(LABEL) as [Prefs['messagesFrom'], string][]}
          onChange={(v) => save({ messagesFrom: v }, `Messages: ${LABEL[v].toLowerCase()}.`)}
        />
      )}
      <StatusLine ok={status.ok} text={status.text} />
      <Note>People you’ve already messaged can always reply. Blocked accounts can never message you.</Note>
    </SettingsShell>
  );
}
