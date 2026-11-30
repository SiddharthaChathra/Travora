'use client';

import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import AccountBadge from '@/components/account/AccountBadge';
import ui from '../ui.module.css';

const LINKS: { href: string; title: string; text: string }[] = [
  { href: '/venture/verification', title: 'Business details & verification', text: 'Name, type, registration, GSTIN, contact, address and map pin.' },
  { href: '/venture/profile', title: 'Profile, hours & photos', text: 'Description, opening hours, amenities, price range, WhatsApp and your packages, rooms or menu.' },
  { href: '/settings/profile', title: 'Account profile', text: 'Profile photo, bio and website shown at the top of your page.' },
  { href: '/settings/account-type', title: 'Accounts on this device', text: 'Switch to or add another account.' },
  { href: '/settings', title: 'All settings', text: 'Notifications, security, blocked accounts and more.' },
];

export default function VentureSettingsPage() {
  const { user } = useAuth();
  const bp = user?.businessProfile;
  return (
    <div className={ui.page}>
      <div className={ui.pageHead}>
        <div>
          <h1 className={ui.title}>Settings</h1>
          {bp && (
            <div style={{ marginTop: 6 }}>
              <AccountBadge kind={bp.businessType} size="sm" verification={bp.verificationStatus} />
            </div>
          )}
        </div>
      </div>
      <ul className={ui.list}>
        {LINKS.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className={ui.row} style={{ textDecoration: 'none' }}>
              <span className={ui.rowTitle}>{l.title} →</span>
              <span className={ui.muted}>{l.text}</span>
            </Link>
          </li>
        ))}
      </ul>
      <section className={ui.card}>
        <h2 className={ui.cardTitle}>Privacy</h2>
        <p className={ui.text}>Business accounts are always public so travellers can find you, read reviews and get in touch.</p>
      </section>
    </div>
  );
}
