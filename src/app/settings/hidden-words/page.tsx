'use client';

import { useState } from 'react';
import { Loading, Note, SettingsShell, StatusLine, ToggleRow, usePrefs } from '@/components/settings/kit';
import ui from '@/app/venture/ui.module.css';
import styles from '../privacy/privacy.module.css';

/** Words and phrases that hold back comments on your posts. Checked by the server. */
export default function HiddenWordsPage() {
  const { prefs, save, status } = usePrefs();
  const [word, setWord] = useState('');

  if (!prefs) {
    return (
      <SettingsShell title="Hidden words" subtitle="Hide comments that contain words you don’t want to see">
        <Loading />
      </SettingsShell>
    );
  }
  const { hiddenWords } = prefs;

  function add(e: React.FormEvent) {
    e.preventDefault();
    const w = word.trim().toLowerCase();
    if (!w || hiddenWords.custom.includes(w)) return setWord('');
    if (w.length > 40) return;
    save({ hiddenWords: { ...hiddenWords, custom: [...hiddenWords.custom, w] } }, `Added “${w}”.`).then((saved) => saved && setWord(''));
  }

  return (
    <SettingsShell title="Hidden words" subtitle="Hide comments that contain words you don’t want to see">
      <ToggleRow
        label="Hide offensive comments"
        help="Holds back comments with common insults and swear words (English and Hindi)."
        checked={hiddenWords.builtIn}
        onChange={(v) => save({ hiddenWords: { ...hiddenWords, builtIn: v } }, v ? 'Offensive comments will be hidden.' : 'Offensive-comment filter off.')}
      />
      <form onSubmit={add} className={styles.card} style={{ display: 'grid', gap: 10 }}>
        <label className={styles.label} htmlFor="hw-add">
          Your words and phrases
        </label>
        <span className={styles.help}>Comments containing any of these are held back. Single words match whole words only.</span>
        <div style={{ display: 'flex', gap: 8 }}>
          <input id="hw-add" className={ui.input} value={word} onChange={(e) => setWord(e.target.value)} maxLength={40} style={{ flex: 1, minWidth: 0 }} />
          <button type="submit" className={ui.primary} disabled={!word.trim() || hiddenWords.custom.length >= 100}>
            Add
          </button>
        </div>
        {hiddenWords.custom.length === 0 ? (
          <span className={styles.help}>No words added yet.</span>
        ) : (
          <ul className={ui.list} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }} aria-label="Hidden words">
            {hiddenWords.custom.map((w) => (
              <li key={w}>
                <button
                  type="button"
                  className={ui.secondary}
                  onClick={() => save({ hiddenWords: { ...hiddenWords, custom: hiddenWords.custom.filter((x) => x !== w) } }, `Removed “${w}”.`)}
                  aria-label={`Remove ${w}`}
                >
                  {w} ×
                </button>
              </li>
            ))}
          </ul>
        )}
      </form>
      <StatusLine ok={status.ok} text={status.text} />
      <Note>Held-back comments are visible only to the person who wrote them, so they won’t know. This applies to new comments on your posts.</Note>
    </SettingsShell>
  );
}
