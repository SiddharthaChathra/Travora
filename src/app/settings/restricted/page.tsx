'use client';

import { Note, PeopleList, SettingsShell } from '@/components/settings/kit';

/** Restricted accounts: quieter than blocking. They aren't told. */
export default function RestrictedAccountsPage() {
  return (
    <SettingsShell title="Restricted accounts" subtitle="Limit someone without blocking or unfollowing them">
      <PeopleList list="restrict" addLabel="Restrict someone" empty="You haven’t restricted anyone." removeLabel="Unrestrict" />
      <Note>
        When you restrict someone, their new comments on your posts are only visible to them and you, and they can’t send you notifications for likes, comments, mentions or
        messages. They can still see your public posts and message you. They aren’t told.
      </Note>
    </SettingsShell>
  );
}
