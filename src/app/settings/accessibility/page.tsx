'use client';

import { ChoiceGroup, Loading, Note, SettingsShell, StatusLine, ToggleRow, usePrefs } from '@/components/settings/kit';
import type { Prefs } from '@/lib/settings-prefs';

const SIZES: [Prefs['accessibility']['textSize'], string][] = [
  ['default', 'Default'],
  ['large', 'Large'],
  ['larger', 'Larger'],
];

/** Display preferences, saved to your account and applied on every device you log in on. */
export default function AccessibilityPage() {
  const { prefs, save, status } = usePrefs();
  const a = prefs?.accessibility;
  return (
    <SettingsShell title="Accessibility" subtitle="Text size, motion and contrast">
      {!a ? (
        <Loading />
      ) : (
        <>
          <ChoiceGroup legend="Text size" name="textSize" value={a.textSize} options={SIZES} onChange={(v) => save({ accessibility: { ...a, textSize: v } }, 'Text size changed.')} />
          <ToggleRow
            label="Reduce motion"
            help="Turns off animations and transitions. Also follows your device’s “reduce motion” setting."
            checked={a.reduceMotion}
            onChange={(v) => save({ accessibility: { ...a, reduceMotion: v } }, v ? 'Motion reduced.' : 'Animations back on.')}
          />
          <ToggleRow
            label="Higher contrast"
            help="Darker text and stronger borders."
            checked={a.highContrast}
            onChange={(v) => save({ accessibility: { ...a, highContrast: v } }, v ? 'Higher contrast on.' : 'Higher contrast off.')}
          />
        </>
      )}
      <StatusLine ok={status.ok} text={status.text} />
      <Note>Videos don’t have captions yet; creators can add text in their captions.</Note>
    </SettingsShell>
  );
}
