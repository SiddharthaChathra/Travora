'use client';

import { Note, PeopleList, SettingsShell } from '@/components/settings/kit';
import styles from '../privacy/privacy.module.css';

/** Muted accounts: their posts or stories are left out of your feed and tray. They aren't told. */
export default function MutedAccountsPage() {
  return (
    <SettingsShell title="Muted accounts" subtitle="Hide someone’s posts or stories without unfollowing them">
      <h3 className={styles.label}>Muted posts</h3>
      <PeopleList list="mute-posts" addLabel="Mute someone’s posts" empty="You haven’t muted anyone’s posts." removeLabel="Unmute" />
      <h3 className={styles.label}>Muted stories</h3>
      <PeopleList list="mute-stories" addLabel="Mute someone’s stories" empty="You haven’t muted anyone’s stories." removeLabel="Unmute" />
      <Note>Muted people aren’t told, and you still follow them. You can also mute from someone’s profile: More → Mute posts or Mute stories.</Note>
    </SettingsShell>
  );
}
