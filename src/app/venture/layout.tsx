'use client';

import React, { useEffect } from 'react';
import VentureSidebar from '@/components/venture/VentureSidebar';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { useRouter, usePathname } from 'next/navigation';
import AccountBadge from '@/components/account/AccountBadge';
import styles from './venture.module.css';

export default function VentureLayout({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname() || '';

  // Identify public listing detail pages (e.g., /venture/listings/list-5)
  const isPublicListingPage = pathname.startsWith('/venture/listings/') && 
                              pathname.split('/').length === 4 &&
                              !pathname.endsWith('/new') && 
                              !pathname.includes('/edit');

  useEffect(() => {
    if (!loading && !isPublicListingPage) {
      if (!user || user.role !== 'business') {
        router.push('/');
      }
    }
  }, [user, loading, router, isPublicListingPage]);

  // Bypass business layout wrapping for public travellers viewing listings
  if (isPublicListingPage) {
    return <>{children}</>;
  }

  if (loading) {
    return (
      <div style={{ display: 'flex', minHeight: '100vh', width: '100%', background: 'var(--bg-gradient)', alignItems: 'center', justifyContent: 'center', color: 'var(--text-secondary)' }}>
        Loading...
      </div>
    );
  }

  if (!user || user.role !== 'business') {
    return null;
  }

  const businessName = user.businessProfile?.businessName || 'Venture Partner';

  return (
    <div className="instagram-container" style={{ display: 'flex', minHeight: '100vh', width: '100%', background: 'var(--bg-gradient)' }}>
      {/* Spacer matching the collapsed desktop sidebar (hidden on phones) */}
      <div className={styles.spacer} />

      <VentureSidebar />

      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <header className={styles.header}>
          <div className={styles.identity}>
            <span className={styles.businessName}>{businessName}</span>
            {/* Real verification status (no invented scores). Tapping it opens the details page. */}
            {user.businessProfile && (
              <Link href="/venture/verification" className={styles.statusLink} aria-label={`Verification: ${user.businessProfile.verificationStatus ?? 'unverified'}. Open business details`}>
                <AccountBadge kind={user.businessProfile.businessType} size="sm" verification={user.businessProfile.verificationStatus} />
              </Link>
            )}
          </div>

          <div className={styles.right}>
            <Link href="/settings/account-type" className={styles.switch} aria-label="Switch accounts">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
                <polyline points="10 17 15 12 10 7" />
                <line x1="15" y1="12" x2="3" y2="12" />
              </svg>
              <span className={styles.switchLabel}>Switch accounts</span>
            </Link>
            <Link href={`/u/${user.username}`} className={styles.avatar} aria-label="View your public profile">
              <img
                src={user.avatarUrl || `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(businessName)}`}
                alt=""
              />
            </Link>
          </div>
        </header>

        <main className={styles.main}>{children}</main>
      </div>
    </div>
  );
}
