'use client';

import React, { createContext, useContext, useEffect } from 'react';
import { MotionConfig } from 'framer-motion';
import { createLocalStore } from '@/lib/local-store';

interface SettingsContextType {
  reduceMotion: boolean;
  setReduceMotion: (reduce: boolean) => void;
}

const SettingsContext = createContext<SettingsContextType | undefined>(undefined);

const reduceMotionStore = createLocalStore('travora_reduce_motion', false, (v): v is boolean => typeof v === 'boolean');

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const reduceMotion = reduceMotionStore.use();

  useEffect(() => {
    document.documentElement.classList.toggle('reduce-motion', reduceMotion);
  }, [reduceMotion]);

  return (
    <SettingsContext.Provider value={{ reduceMotion, setReduceMotion: reduceMotionStore.set }}>
      <MotionConfig transition={reduceMotion ? { type: 'tween', duration: 0 } : undefined}>
        {children}
      </MotionConfig>
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  const context = useContext(SettingsContext);
  if (!context) {
    throw new Error('useSettings must be used within SettingsProvider');
  }
  return context;
}
