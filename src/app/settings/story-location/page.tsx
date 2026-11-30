'use client';

import Link from 'next/link';
import { ChoiceGroup, Note, PeopleList, SettingsShell, StatusLine, ToggleRow, usePrefs } from '@/components/settings/kit';
import type { Prefs } from '@/lib/settings-prefs';
import styles from '../privacy/privacy.module.css';

const REPLIES: Record<Prefs['storyReplies'], string> = {
  everyone: 'Everyone who can see your story',
  following: 'People you follow',
  off: 'No one',
};

/** Who can see, reply to and share your stories. */
export default function StoryPrivacyPage() {
  const { prefs, save, status } = usePrefs();
  return (
    <SettingsShell title="Story privacy" subtitle="Who can see, reply to and share your stories">
      {prefs && (
        <>
          <ChoiceGroup
            legend="Who can reply or react"
            help="Replies and reactions arrive in your messages."
            name="storyReplies"
            value={prefs.storyReplies}
            options={Object.entries(REPLIES) as [Prefs['storyReplies'], string][]}
            onChange={(v) => save({ storyReplies: v }, `Story replies: ${REPLIES[v].toLowerCase()}.`)}
          />
          <ToggleRow
            label="Allow sharing in messages"
            help="People who can see your story can send it to someone. The person they send it to only sees it if they’re allowed to see your stories."
            checked={prefs.allowStoryShares}
            onChange={(v) => save({ allowStoryShares: v }, v ? 'Your stories can be shared in messages.' : 'Your stories can’t be shared.')}
          />
          <StatusLine ok={status.ok} text={status.text} />
        </>
      )}
      <h3 className={styles.label}>Hide your stories from</h3>
      <PeopleList list="hide-story" addLabel="Hide your stories from" empty="Your stories are visible to all your followers." removeLabel="Show again" />
      <Note>
        People on this list won’t see any of your stories or highlights, even if they follow you. They aren’t told. To share a story with only a few people, use{' '}
        <Link href="/settings/close-friends">Close friends</Link>. Travora doesn’t share your live location; a story only shows a place if you type it in the caption.
      </Note>
    </SettingsShell>
  );
}
