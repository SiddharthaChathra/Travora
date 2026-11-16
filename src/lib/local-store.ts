'use client';

import { useSyncExternalStore } from 'react';

export interface LocalStore<T> {
  /** Current value (fallback during SSR or if storage is unavailable/corrupt). */
  get(): T;
  set(value: T): void;
  update(fn: (current: T) => T): void;
  /** React hook: re-renders when the value changes, including from other tabs. */
  use(): T;
}

interface Codec {
  parse(raw: string): unknown;
  stringify(value: unknown): string;
}

const JSON_CODEC: Codec = { parse: JSON.parse, stringify: (v) => JSON.stringify(v) };
/** For values stored as plain strings (e.g. `dark`) by earlier versions of the app. */
export const RAW_STRING_CODEC: Codec = { parse: (raw) => raw, stringify: (v) => String(v) };

/**
 * A typed value persisted in localStorage and read through
 * useSyncExternalStore — SSR-safe (server sees the fallback) and no
 * setState-in-effect needed to load it.
 */
export function createLocalStore<T>(
  key: string,
  fallback: T,
  validate: (value: unknown) => value is T,
  codec: Codec = JSON_CODEC,
): LocalStore<T> {
  const listeners = new Set<() => void>();
  // useSyncExternalStore needs a stable reference while the stored value is unchanged.
  let cachedRaw: string | null | undefined;
  let cachedValue = fallback;

  const get = (): T => {
    let raw: string | null;
    try {
      raw = localStorage.getItem(key);
    } catch {
      return fallback;
    }
    if (raw !== cachedRaw) {
      cachedRaw = raw;
      try {
        const parsed: unknown = raw === null ? fallback : codec.parse(raw);
        cachedValue = validate(parsed) ? parsed : fallback;
      } catch {
        cachedValue = fallback;
      }
    }
    return cachedValue;
  };

  const set = (value: T) => {
    try {
      localStorage.setItem(key, codec.stringify(value));
    } catch {
      // Storage full or unavailable; the value simply isn't persisted.
    }
    listeners.forEach((notify) => notify());
  };

  const subscribe = (onChange: () => void) => {
    listeners.add(onChange);
    const onStorage = (e: StorageEvent) => {
      if (e.key === key) onChange();
    };
    window.addEventListener('storage', onStorage);
    return () => {
      listeners.delete(onChange);
      window.removeEventListener('storage', onStorage);
    };
  };

  return {
    get,
    set,
    update: (fn) => set(fn(get())),
    use: () => useSyncExternalStore(subscribe, get, () => fallback),
  };
}

/** Validator for "an array" — element shape is trusted since only this app writes these keys. */
export const isArray = <T,>(value: unknown): value is T[] => Array.isArray(value);
