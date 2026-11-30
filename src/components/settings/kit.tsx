'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch } from '@/lib/api-client';
import ToggleSwitch from '@/components/shared/ToggleSwitch';
import { DEFAULT_PREFS, type Prefs, type PrefsPatch } from '@/lib/settings-prefs';
import ui from '@/app/venture/ui.module.css';
import styles from '@/app/settings/privacy/privacy.module.css';

/** Page frame shared by the settings pages: back button, title, subtitle. */
export function SettingsShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  const router = useRouter();
  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <button type="button" className={styles.back} onClick={() => router.push('/settings')} aria-label="Back to settings">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
            <polyline points="15 18 9 12 15 6" />
          </svg>
        </button>
        <div>
          <h2 className={styles.title}>{title}</h2>
          <p className={styles.subtitle}>{subtitle}</p>
        </div>
      </div>
      {children}
    </div>
  );
}

export function Note({ children }: { children: ReactNode }) {
  return (
    <div className={styles.copy}>
      <p>{children}</p>
    </div>
  );
}

export function StatusLine({ ok, text }: { ok: boolean; text: string }) {
  if (!text) return null;
  return (
    <p className={ok ? styles.ok : styles.error} role={ok ? 'status' : 'alert'}>
      {text}
    </p>
  );
}

/** Loads your settings and saves changes straight away (optimistic, rolled back on failure). */
export function usePrefs() {
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [status, setStatus] = useState<{ ok: boolean; text: string }>({ ok: true, text: '' });

  useEffect(() => {
    let alive = true;
    apiFetch<{ prefs: Prefs }>('/api/user/settings').then((r) => {
      if (!alive) return;
      if (r.ok) setPrefs(r.data.prefs);
      else {
        setPrefs(DEFAULT_PREFS);
        setStatus({ ok: false, text: r.data.message ?? 'Couldn’t load your settings.' });
      }
    });
    return () => {
      alive = false;
    };
  }, []);

  const save = useCallback(
    async (patch: PrefsPatch, done = 'Saved.') => {
      const before = prefs;
      setPrefs((p) => (p ? { ...p, ...patch } : p));
      setStatus({ ok: true, text: '' });
      const r = await apiFetch<{ prefs: Prefs }>('/api/user/settings', { method: 'PATCH', json: patch });
      if (r.ok) {
        setPrefs(r.data.prefs);
        setStatus({ ok: true, text: done });
        if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('travora:prefs', { detail: r.data.prefs }));
      } else {
        setPrefs(before);
        setStatus({ ok: false, text: r.data.message ?? 'Couldn’t save. Please try again.' });
      }
      return r.ok;
    },
    [prefs],
  );

  return { prefs, save, status };
}

export function ToggleRow({ label, help, checked, onChange, disabled }: { label: string; help?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <div className={styles.card}>
      <div className={styles.cardText}>
        <span className={styles.label}>{label}</span>
        {help && <span className={styles.help}>{help}</span>}
      </div>
      <ToggleSwitch checked={checked} onChange={onChange} disabled={disabled} label={label} />
    </div>
  );
}

export function ChoiceGroup<T extends string>({
  legend,
  help,
  name,
  value,
  options,
  onChange,
  disabled,
}: {
  legend: string;
  help?: string;
  name: string;
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset className={styles.card} style={{ display: 'grid', gap: 10, margin: 0 }}>
      <legend className={styles.label} style={{ float: 'left', width: '100%', padding: 0 }}>
        {legend}
      </legend>
      {help && <span className={styles.help}>{help}</span>}
      {options.map(([v, label]) => (
        <label key={v} style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 32, fontSize: 14, color: 'var(--text-primary)', cursor: 'pointer' }}>
          <input type="radio" name={name} value={v} checked={value === v} onChange={() => onChange(v)} disabled={disabled} style={{ width: 18, height: 18 }} />
          {label}
        </label>
      ))}
    </fieldset>
  );
}

export function Loading() {
  return (
    <p className={styles.help} role="status">
      Loading…
    </p>
  );
}

interface Person {
  username: string;
  name: string;
  avatar: string | null;
  addedAt: string;
}

/**
 * One of your per-person lists (muted, restricted, close friends, hidden story): see who's on it,
 * add someone by username, remove people. Nobody is told.
 */
export function PeopleList({ list, empty, addLabel, addHelp, removeLabel }: { list: string; empty: string; addLabel: string; addHelp?: string; removeLabel: string }) {
  const [people, setPeople] = useState<Person[] | null>(null);
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [status, setStatus] = useState<{ ok: boolean; text: string }>({ ok: true, text: '' });

  const load = useCallback(async () => {
    const r = await apiFetch<{ people: Person[] }>(`/api/user/lists/${list}`);
    if (r.ok) setPeople(r.data.people);
    else {
      setPeople([]);
      setStatus({ ok: false, text: r.data.message ?? 'Couldn’t load this list.' });
    }
  }, [list]);

  useEffect(() => {
    let alive = true;
    apiFetch<{ people: Person[] }>(`/api/user/lists/${list}`).then((r) => {
      if (!alive) return;
      if (r.ok) setPeople(r.data.people);
      else {
        setPeople([]);
        setStatus({ ok: false, text: r.data.message ?? 'Couldn’t load this list.' });
      }
    });
    return () => {
      alive = false;
    };
  }, [list]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const u = username.trim().replace(/^@/, '').toLowerCase();
    if (!u) return;
    setBusy('add');
    setStatus({ ok: true, text: '' });
    const r = await apiFetch(`/api/user/lists/${list}`, { method: 'POST', json: { username: u } });
    setBusy(null);
    if (!r.ok) return setStatus({ ok: false, text: r.data.message ?? 'Couldn’t add them.' });
    setUsername('');
    setStatus({ ok: true, text: `Added @${u}.` });
    await load();
  }

  async function remove(u: string) {
    setBusy(u);
    setStatus({ ok: true, text: '' });
    const r = await apiFetch(`/api/user/lists/${list}?username=${encodeURIComponent(u)}`, { method: 'DELETE' });
    setBusy(null);
    if (!r.ok) return setStatus({ ok: false, text: r.data.message ?? 'Couldn’t remove them.' });
    setPeople((prev) => prev?.filter((p) => p.username !== u) ?? null);
    setStatus({ ok: true, text: `Removed @${u}.` });
  }

  return (
    <>
      <form onSubmit={add} className={styles.card} style={{ display: 'grid', gap: 10 }}>
        <label className={styles.label} htmlFor={`add-${list}`}>
          {addLabel}
        </label>
        {addHelp && <span className={styles.help}>{addHelp}</span>}
        <div style={{ display: 'flex', gap: 8 }}>
          <input id={`add-${list}`} className={ui.input} value={username} onChange={(e) => setUsername(e.target.value)} placeholder="username" autoCapitalize="none" autoCorrect="off" style={{ flex: 1, minWidth: 0 }} />
          <button type="submit" className={ui.primary} disabled={busy === 'add' || !username.trim()}>
            {busy === 'add' ? 'Adding…' : 'Add'}
          </button>
        </div>
      </form>
      <StatusLine ok={status.ok} text={status.text} />
      {people === null ? (
        <Loading />
      ) : people.length === 0 ? (
        <div className={styles.card}>
          <span className={styles.help}>{empty}</span>
        </div>
      ) : (
        <ul className={ui.list} aria-label={addLabel}>
          {people.map((p) => (
            <li key={p.username} className={styles.card}>
              <div className={styles.cardText} style={{ minWidth: 0 }}>
                <span className={styles.label}>{p.name || `@${p.username}`}</span>
                <span className={styles.help}>@{p.username}</span>
              </div>
              <button type="button" className={ui.secondary} onClick={() => remove(p.username)} disabled={busy === p.username}>
                {busy === p.username ? 'Removing…' : removeLabel}
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
