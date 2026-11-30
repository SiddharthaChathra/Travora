'use client';

import { Note, PeopleList, SettingsShell } from '@/components/settings/kit';

/** Close friends: who sees the stories you share to "Close friends only". */
export default function CloseFriendsPage() {
  return (
    <SettingsShell title="Close friends" subtitle="Share some stories with a smaller group">
      <PeopleList list="close-friend" addLabel="Add a close friend" addHelp="Choose from people who follow you." empty="Your close friends list is empty." removeLabel="Remove" />
      <Note>When you add a story, choose “Close friends only” and only the people here will see it. Nobody is told when you add or remove them.</Note>
    </SettingsShell>
  );
}
