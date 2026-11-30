'use client';

import { useEffect } from 'react';
import { apiFetch } from '@/lib/api-client';
import { useAuth } from '@/context/AuthContext';
import { useSettings } from '@/context/SettingsContext';
import type { Prefs } from '@/lib/settings-prefs';

/**
 * Applies Settings → Accessibility (saved to the account) on every page: text size and contrast as
 * attributes on <html>, and reduce motion through the existing motion setting.
 */
export default function ApplyAccessibility() {
  const { user } = useAuth();
  const { setReduceMotion } = useSettings();

  useEffect(() => {
    const root = document.documentElement;
    const apply = (a: Prefs['accessibility'] | null) => {
      if (!a) {
        root.removeAttribute('data-text-size');
        root.removeAttribute('data-contrast');
        return;
      }
      if (a.textSize === 'default') root.removeAttribute('data-text-size');
      else root.setAttribute('data-text-size', a.textSize);
      if (a.highContrast) root.setAttribute('data-contrast', 'high');
      else root.removeAttribute('data-contrast');
      setReduceMotion(a.reduceMotion);
    };

    if (!user) {
      apply(null);
      return;
    }
    let alive = true;
    apiFetch<{ prefs: Prefs }>('/api/user/settings').then((r) => {
      if (alive && r.ok) apply(r.data.prefs.accessibility);
    });
    const onChange = (e: Event) => apply((e as CustomEvent<Prefs>).detail.accessibility);
    window.addEventListener('travora:prefs', onChange);
    return () => {
      alive = false;
      window.removeEventListener('travora:prefs', onChange);
    };
  }, [user?.id, setReduceMotion]); // eslint-disable-line react-hooks/exhaustive-deps

  return null;
}
