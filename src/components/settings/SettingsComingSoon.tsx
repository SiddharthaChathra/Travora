'use client';

import Link from 'next/link';
import ui from '@/app/venture/ui.module.css';

/** Shown for a settings page that has no backend yet, instead of switches that wouldn't save. */
export default function SettingsComingSoon({ title }: { title: string }) {
  return (
    <div style={{ maxWidth: 560, display: 'grid', gap: 16 }}>
      <h2 style={{ margin: 0, fontSize: 22, fontWeight: 800, color: 'var(--text-primary)' }}>{title}</h2>
      <div className={`${ui.card} ${ui.empty}`} role="status">
        <strong>Coming soon</strong>
        This setting isn’t available yet. Nothing here is saved, so we’ve hidden it until it works for real.
        <Link href="/settings" className={ui.secondary}>
          Back to settings
        </Link>
      </div>
    </div>
  );
}
