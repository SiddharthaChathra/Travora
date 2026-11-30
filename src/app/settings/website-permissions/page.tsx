'use client';

import { useEffect, useState } from 'react';
import { Note, SettingsShell } from '@/components/settings/kit';
import styles from '../privacy/privacy.module.css';

type State = 'granted' | 'denied' | 'prompt' | 'unsupported';

const PERMISSIONS: [string, string, string][] = [
  ['camera', 'Camera', 'Used only when you take a photo or video to post.'],
  ['microphone', 'Microphone', 'Used only when you record a video with sound.'],
  ['geolocation', 'Location', 'Used only when you tap “use my location” in the trip planner or a business profile.'],
  ['notifications', 'Browser notifications', 'Travora doesn’t send browser notifications yet.'],
];

const LABEL: Record<State, string> = {
  granted: 'Allowed',
  denied: 'Blocked',
  prompt: 'Ask each time',
  unsupported: 'Not reported by this browser',
};

/** What this browser lets Travora use. Read live from the browser; change it in browser settings. */
export default function WebsitePermissionsPage() {
  const [states, setStates] = useState<Record<string, State>>({});

  useEffect(() => {
    let alive = true;
    (async () => {
      const out: Record<string, State> = {};
      for (const [name] of PERMISSIONS) {
        try {
          const s = await navigator.permissions.query({ name: name as PermissionName });
          out[name] = s.state as State;
        } catch {
          out[name] = 'unsupported';
        }
      }
      if (alive) setStates(out);
    })();
    return () => {
      alive = false;
    };
  }, []);

  return (
    <SettingsShell title="Website permissions" subtitle="What this browser lets Travora use">
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 10 }} aria-label="Permissions">
        {PERMISSIONS.map(([name, label, help]) => (
          <li key={name} className={styles.card}>
            <div className={styles.cardText}>
              <span className={styles.label}>{label}</span>
              <span className={styles.help}>{help}</span>
            </div>
            <span className={styles.help} style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>
              {states[name] ? LABEL[states[name]] : '…'}
            </span>
          </li>
        ))}
      </ul>
      <Note>These come from your browser, for this device only. To change one, use the site settings in your browser (usually the lock icon next to the address). No other apps are connected to your Travora account.</Note>
    </SettingsShell>
  );
}
