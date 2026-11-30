'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api-client';
import { Loading, Note, SettingsShell } from '@/components/settings/kit';
import styles from '../privacy/privacy.module.css';

interface Status {
  standing: 'good' | 'warned';
  memberSince: string;
  verified: boolean;
  actioned: { about: 'account' | 'post'; reason: string; decidedAt: string | null }[];
  openReports: number;
}

const REASON: Record<string, string> = {
  spam: 'Spam',
  fake: 'Fake or impersonation',
  offensive: 'Offensive content',
  harassment: 'Harassment',
  misleading: 'Misleading information',
  other: 'Other',
};

/** Your standing, from real moderation decisions. */
export default function AccountStatusPage() {
  const [data, setData] = useState<Status | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    apiFetch<Status>('/api/user/status').then((r) => {
      if (!alive) return;
      if (r.ok) setData(r.data);
      else setError(r.data.message ?? 'Couldn’t load your account status.');
    });
    return () => {
      alive = false;
    };
  }, []);

  return (
    <SettingsShell title="Account status" subtitle="Whether anything you posted broke the community rules">
      {error && <p className={styles.error} role="alert">{error}</p>}
      {!data && !error && <Loading />}
      {data && (
        <>
          <div className={styles.card}>
            <div className={styles.cardText}>
              <span className={styles.label}>{data.standing === 'good' ? 'Your account is in good standing' : 'Some of your content broke the rules'}</span>
              <span className={styles.help}>
                Member since {new Date(data.memberSince).toLocaleDateString(undefined, { dateStyle: 'long' })}
                {data.verified ? ' · Verified' : ''}
              </span>
            </div>
          </div>
          {data.actioned.length > 0 && (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 10 }} aria-label="Decisions">
              {data.actioned.map((a, i) => (
                <li key={i} className={styles.card}>
                  <div className={styles.cardText}>
                    <span className={styles.label}>
                      {REASON[a.reason] ?? a.reason} ({a.about === 'post' ? 'a post' : 'your account'})
                    </span>
                    <span className={styles.help}>Staff agreed with a report{a.decidedAt ? ` on ${new Date(a.decidedAt).toLocaleDateString()}` : ''}.</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <Note>
            {data.openReports === 0
              ? 'No reports about you are waiting for review.'
              : `${data.openReports} report${data.openReports === 1 ? ' is' : 's are'} waiting for staff review. Most reports are dismissed; you’ll only see a decision here if staff agree.`}{' '}
            Who reported you is never shown.
          </Note>
        </>
      )}
    </SettingsShell>
  );
}
