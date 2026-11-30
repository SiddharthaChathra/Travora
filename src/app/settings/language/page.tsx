'use client';

import Link from 'next/link';
import { ChoiceGroup, Loading, Note, SettingsShell, StatusLine, usePrefs } from '@/components/settings/kit';
import { PLAN_LANGUAGES, type PlanLanguage } from '@/lib/settings-prefs';
import styles from '../privacy/privacy.module.css';

/** The language your AI trip plans are written in. The app itself is in English. */
export default function LanguagePage() {
  const { prefs, save, status } = usePrefs();
  return (
    <SettingsShell title="Language" subtitle="Choose the language for your trip plans">
      <div className={styles.card}>
        <div className={styles.cardText}>
          <span className={styles.label}>App language: English</span>
          <span className={styles.help}>Travora’s screens are only available in English for now.</span>
        </div>
      </div>
      {!prefs ? (
        <Loading />
      ) : (
        <ChoiceGroup
          legend="Trip plan language"
          help="New trip plans and re-planned days are written in this language. Place names stay as they are on the map."
          name="planLanguage"
          value={prefs.planLanguage}
          options={Object.entries(PLAN_LANGUAGES) as [PlanLanguage, string][]}
          onChange={(v) => save({ planLanguage: v }, `Trip plans will be written in ${PLAN_LANGUAGES[v].split(' (')[0]}.`)}
        />
      )}
      <StatusLine ok={status.ok} text={status.text} />
      <Note>
        Plans you already made keep their language; re-plan a day or <Link href="/trip-planner">plan a new trip</Link> to use the new one.
      </Note>
    </SettingsShell>
  );
}
