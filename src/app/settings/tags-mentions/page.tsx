'use client';

import { ChoiceGroup, Loading, Note, SettingsShell, StatusLine, usePrefs } from '@/components/settings/kit';
import type { Prefs } from '@/lib/settings-prefs';

const LABEL: Record<Prefs['mentionsFrom'], string> = {
  everyone: 'Everyone',
  following: 'People you follow',
  off: 'No one',
};

/** Who can @mention you (and notify you about it). */
export default function MentionsSettingsPage() {
  const { prefs, save, status } = usePrefs();
  return (
    <SettingsShell title="Mentions" subtitle="Choose who can @mention you">
      {!prefs ? (
        <Loading />
      ) : (
        <ChoiceGroup
          legend="Who can @mention you"
          name="mentionsFrom"
          value={prefs.mentionsFrom}
          options={Object.entries(LABEL) as [Prefs['mentionsFrom'], string][]}
          onChange={(v) => save({ mentionsFrom: v }, `Mentions: ${LABEL[v].toLowerCase()}.`)}
        />
      )}
      <StatusLine ok={status.ok} text={status.text} />
      <Note>
        When someone writes @yourname in a post or comment, you get a notification if they’re allowed here. If they aren’t, the text still shows your name but you aren’t
        notified. Travora doesn’t have photo tags.
      </Note>
    </SettingsShell>
  );
}
