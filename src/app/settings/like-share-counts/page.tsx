'use client';

import { Loading, Note, SettingsShell, StatusLine, ToggleRow, usePrefs } from '@/components/settings/kit';

/** Hide like counts while browsing, or on your own posts. Applied by the server. */
export default function LikeCountsPage() {
  const { prefs, save, status } = usePrefs();
  return (
    <SettingsShell title="Like counts" subtitle="Choose whether like counts are shown">
      {!prefs ? (
        <Loading />
      ) : (
        <>
          <ToggleRow
            label="Hide like counts while browsing"
            help="You won’t see how many likes other people’s posts and reels have."
            checked={prefs.hideLikeCounts}
            onChange={(v) => save({ hideLikeCounts: v }, v ? 'Like counts hidden while you browse.' : 'Like counts shown again.')}
          />
          <ToggleRow
            label="Hide like counts on your posts"
            help="Other people won’t see how many likes your posts have. You still can."
            checked={prefs.hideMyLikeCounts}
            onChange={(v) => save({ hideMyLikeCounts: v }, v ? 'Your like counts are hidden from others.' : 'Your like counts are visible again.')}
          />
        </>
      )}
      <StatusLine ok={status.ok} text={status.text} />
      <Note>People can still like posts; only the number is hidden.</Note>
    </SettingsShell>
  );
}
