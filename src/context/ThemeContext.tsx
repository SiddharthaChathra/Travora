'use client';

import React, { createContext, useContext, useEffect, useSyncExternalStore } from 'react';
import { createLocalStore, RAW_STRING_CODEC } from '@/lib/local-store';

type Theme = 'light' | 'dark';

interface ThemeContextType {
  theme: Theme;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

/** The user's explicit choice; null means "follow the system setting". */
const themeStore = createLocalStore<Theme | null>(
  'travora_theme',
  null,
  (v): v is Theme | null => v === 'light' || v === 'dark' || v === null,
  RAW_STRING_CODEC,
);

const DARK_QUERY = '(prefers-color-scheme: dark)';
const subscribeToSystemTheme = (onChange: () => void) => {
  const query = window.matchMedia(DARK_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
};
const systemPrefersDark = () => window.matchMedia(DARK_QUERY).matches;

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const chosen = themeStore.use();
  const prefersDark = useSyncExternalStore(subscribeToSystemTheme, systemPrefersDark, () => false);
  const theme: Theme = chosen ?? (prefersDark ? 'dark' : 'light');

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const toggleTheme = () => themeStore.set(theme === 'light' ? 'dark' : 'light');

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}
