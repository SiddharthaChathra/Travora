'use client';

import Link from 'next/link';
import { SettingsShell } from '@/components/settings/kit';
import styles from '../privacy/privacy.module.css';

const STORED: [string, string][] = [
  ['Your account', 'Username, name, email, password (stored only as a secure hash), and the profile details you add: photo, bio, website, country, optional birth year and gender.'],
  ['What you share', 'Posts, reels, vlogs, stories (kept in your archive after 24 hours until you delete them), comments, likes, saves and follows.'],
  ['Messages', 'Direct messages between you and the other person. They’re visible only to the two of you, and there’s no tool for staff to browse them.'],
  ['Trips', 'Trip plans you make, including the places and dates you enter. Shared links work only for people you send them to.'],
  ['Business activity', 'Enquiries and reviews you send or receive.'],
  ['Security', 'Signed-in devices and a record of important account changes, to protect your account.'],
];

/** What Travora stores and the controls you have. Plain language, matching what the app actually does. */
export default function PrivacyCenterPage() {
  return (
    <SettingsShell title="Privacy center" subtitle="What Travora keeps about you, and your controls">
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 10 }} aria-label="What we store">
        {STORED.map(([title, text]) => (
          <li key={title} className={styles.card}>
            <div className={styles.cardText}>
              <span className={styles.label}>{title}</span>
              <span className={styles.help}>{text}</span>
            </div>
          </li>
        ))}
      </ul>
      <div className={styles.card}>
        <div className={styles.cardText}>
          <span className={styles.label}>We don’t</span>
          <span className={styles.help}>
            Track your live location, sell your data, or show your email or phone to other people. Photo location data (EXIF) is removed when you upload.
          </span>
        </div>
      </div>
      <div className={styles.card}>
        <div className={styles.cardText}>
          <span className={styles.label}>Your controls</span>
          <span className={styles.help}>
            <Link href="/settings/privacy" className={styles.link}>Account privacy</Link> ·{' '}
            <Link href="/settings/blocked" className={styles.link}>Blocked accounts</Link> ·{' '}
            <Link href="/settings/archiving" className={styles.link}>Download your data</Link> ·{' '}
            <Link href="/settings/account" className={styles.link}>Delete your account</Link>
          </span>
        </div>
      </div>
    </SettingsShell>
  );
}
