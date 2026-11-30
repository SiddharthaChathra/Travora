'use client';

import Link from 'next/link';
import { ChoiceGroup, Loading, Note, SettingsShell, StatusLine, usePrefs } from '@/components/settings/kit';
import type { Prefs } from '@/lib/settings-prefs';

const LABEL: Record<Prefs['commentsFrom'], string> = {
  everyone: 'Everyone',
  followers: 'Your followers',
  following: 'People you follow',
  off: 'No one (comments off)',
};

/** Who can comment on your posts. Enforced by the server. */
export default function CommentsSettingsPage() {
  const { prefs, save, status } = usePrefs();
  return (
    <SettingsShell title="Comments" subtitle="Choose who can comment on your posts">
      {!prefs ? (
        <Loading />
      ) : (
        <ChoiceGroup
          legend="Allow comments from"
          name="commentsFrom"
          value={prefs.commentsFrom}
          options={Object.entries(LABEL) as [Prefs['commentsFrom'], string][]}
          onChange={(v) => save({ commentsFrom: v }, `Comments: ${LABEL[v].toLowerCase()}.`)}
        />
      )}
      <StatusLine ok={status.ok} text={status.text} />
      <Note>
        This applies to all your posts, including ones you’ve already shared. Existing comments stay. To filter certain words, use{' '}
        <Link href="/settings/hidden-words">Hidden words</Link>.
      </Note>
    </SettingsShell>
  );
}
