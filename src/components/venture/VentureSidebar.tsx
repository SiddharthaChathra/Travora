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
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="3" width="7" height="9" /><rect x="14" y="3" width="7" height="5" /><rect x="14" y="12" width="7" height="9" /><rect x="3" y="16" width="7" height="5" />
        </svg>
      ),
    },
    {
      id: 'enquiries',
      label: 'Enquiries',
      href: '/venture/enquiries',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M22 12h-6l-2 3h-4l-2-3H2" /><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
        </svg>
      ),
    },
    {
      id: 'reviews',
      label: 'Reviews',
      href: '/venture/reviews',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
        </svg>
      ),
    },
    {
      id: 'profile',
      label: 'Profile',
      href: '/venture/profile',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><polyline points="9 22 9 12 15 12 15 22" />
        </svg>
      ),
    },
    {
      id: 'promotions',
      label: 'Offers',
      href: '/venture/promotions',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" /><line x1="7" y1="7" x2="7.01" y2="7" />
        </svg>
      ),
    },
    {
      id: 'analytics',
      label: 'Analytics',
      href: '/venture/analytics',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <line x1="18" y1="20" x2="18" y2="10" /><line x1="12" y1="20" x2="12" y2="4" /><line x1="6" y1="20" x2="6" y2="14" />
        </svg>
      ),
    },
    {
      id: 'messages',
      label: 'Messages',
      href: '/venture/messages',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
      ),
    },
    {
      id: 'settings',
      label: 'Settings',
      href: '/venture/settings',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      ),
    },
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
