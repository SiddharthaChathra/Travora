'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import Logo from '@/components/Logo';
import { motion } from 'framer-motion';
import styles from '@/app/venture/venture.module.css';

interface SidebarItem {
  id: string;
  label: string;
  href: string;
  icon: React.ReactNode;
}

export default function VentureSidebar() {
  const pathname = usePathname() || '';

  const menuItems: SidebarItem[] = [
    {
      id: 'dashboard',
      label: 'Dashboard',
      href: '/venture/dashboard',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="3" width="7" height="9" />
          <rect x="14" y="3" width="7" height="5" />
          <rect x="14" y="12" width="7" height="9" />
          <rect x="3" y="16" width="7" height="5" />
        </svg>
      )
    },
    {
      id: 'listings',
      label: 'Listings',
      href: '/venture/listings',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
          <polyline points="9 22 9 12 15 12 15 22" />
        </svg>
      )
    },
    {
      id: 'bookings',
      label: 'Bookings',
      href: '/venture/bookings',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
          <line x1="16" y1="2" x2="16" y2="6" />
          <line x1="8" y1="2" x2="8" y2="6" />
          <line x1="3" y1="10" x2="21" y2="10" />
        </svg>
      )
    },
    {
      id: 'packages',
      label: 'Packages',
      href: '/venture/packages',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
          <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
          <line x1="12" y1="22.08" x2="12" y2="12" />
        </svg>
      )
    },
    {
      id: 'sponsorships',
      label: 'Sponsorships',
      href: '/venture/sponsorships',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      )
    },
    {
      id: 'ads',
      label: 'Ads & Promotion',
      href: '/venture/ads',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
        </svg>
      )
    },
    {
      id: 'payments',
      label: 'Payments',
      href: '/venture/payments',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="2" y="4" width="20" height="16" rx="2" ry="2" />
          <line x1="12" y1="10" x2="12" y2="16" />
          <line x1="8" y1="12" x2="16" y2="12" />
        </svg>
      )
    },
    {
      id: 'team',
      label: 'Team Members',
      href: '/venture/team',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <line x1="19" y1="8" x2="19" y2="14" />
          <line x1="22" y1="11" x2="16" y2="11" />
        </svg>
      )
    },
    {
      id: 'messages',
      label: 'Messages',
      href: '/venture/messages',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
      )
    },
    {
      id: 'settings',
      label: 'Settings',
      href: '/venture/settings',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      )
    }
  ];

  return (
    <>
    <aside className="instagram-sidebar" style={{ position: 'fixed', left: 0, top: 0, bottom: 0, zIndex: 100, background: 'var(--left-pane-bg)', borderRight: '1px solid var(--card-border)', display: 'flex', flexDirection: 'column', alignItems: 'flex-start', padding: '24px 12px 12px 12px', transition: 'width 0.35s ease' }}>
      <div className="instagram-sidebar-logo-container">
        <span className="instagram-sidebar-logo-icon" style={{ flexShrink: 0 }}>
          <Logo width={24} height={24} />
        </span>
        <span className="instagram-sidebar-logo-text" style={{ fontStyle: 'normal' }}>
          Travora
        </span>
      </div>

      <nav className="instagram-sidebar-menu">
        {menuItems.map((item) => {
          const isActive = pathname.startsWith(item.href) || pathname === item.href;
          return (
            <Link 
              key={item.id} 
              href={item.href} 
              className="instagram-sidebar-item" 
              style={{ 
                display: 'flex', 
                alignItems: 'center', 
                textDecoration: 'none',
                position: 'relative',
                color: isActive ? 'var(--primary)' : 'var(--text-primary)',
              }}
            >
              {isActive && (
                <motion.div
                  layoutId="active-indicator-venture"
                  style={{
                    position: 'absolute',
                    inset: 0,
                    backgroundColor: 'rgba(29, 111, 209, 0.08)',
                    borderRadius: '8px',
                    zIndex: -1
                  }}
                  transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                />
              )}
              <motion.span 
                className="instagram-sidebar-item-icon" 
                whileHover={{ scale: 1.15 }}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                {item.icon}
              </motion.span>
              <span className="instagram-sidebar-item-label" style={{ fontWeight: isActive ? 700 : 500 }}>
                {item.label}
              </span>
            </Link>
          );
        })}
      </nav>
      
      <div style={{ width: '100%', borderTop: '1px solid var(--card-border)', paddingTop: '12px', marginTop: 'auto' }}>
        <Link 
          href="/settings/account-type" 
          className="instagram-sidebar-item" 
          style={{ display: 'flex', alignItems: 'center', textDecoration: 'none' }}
        >
          <span className="instagram-sidebar-item-icon" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
          </span>
          <span className="instagram-sidebar-item-label" style={{ color: 'var(--text-muted)' }}>
            Switch Accounts
          </span>
        </Link>
      </div>
    </aside>

    {/* Phones: the sidebar is hidden, so the same sections become a scrollable bottom tab bar. */}
    <nav className={styles.mobileTabs} aria-label="Business sections">
      {menuItems.map((item) => {
        const isActive = pathname.startsWith(item.href);
        return (
          <Link key={item.id} href={item.href} className={`${styles.tab} ${isActive ? styles.tabOn : ''}`} aria-current={isActive ? 'page' : undefined}>
            <span aria-hidden="true">{item.icon}</span>
            {item.label}
          </Link>
        );
      })}
    </nav>
    </>
  );
}
