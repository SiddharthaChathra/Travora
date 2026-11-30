'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { apiFetch } from '@/lib/api-client';
import type { PlaceInput } from '@/lib/trip/schema';
import ui from '@/app/venture/ui.module.css';
import s from './trip.module.css';

interface Props {
  label: string;
  value: PlaceInput | null;
  onChange: (p: PlaceInput | null) => void;
  placeholder?: string;
  /** Text to search for on mount (e.g. a destination from the URL). */
  initialQuery?: string;
  error?: string;
  hint?: string;
}

/** Search box for a real place (OpenStreetMap geocoder through our server). Accessible combobox. */
export default function PlaceSearch({ label, value, onChange, placeholder, initialQuery = '', error, hint }: Props) {
  const id = useId();
  const [q, setQ] = useState(initialQuery);
  const [results, setResults] = useState<PlaceInput[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [status, setStatus] = useState<'idle' | 'loading' | 'error' | 'empty'>('idle');
  const [message, setMessage] = useState('');
  const seq = useRef(0);

  useEffect(() => {
    if (value) return;
    const term = q.trim();
    if (term.length < 3) return;
    const mine = ++seq.current;
    const t = setTimeout(async () => {
      setStatus('loading');
      const r = await apiFetch<{ places: PlaceInput[] }>(`/api/geo/search?q=${encodeURIComponent(term)}`);
      if (mine !== seq.current) return;
      if (!r.ok) {
        setStatus('error');
        setMessage(r.data.message ?? 'Search is busy. Try again in a moment.');
        setResults([]);
        return;
      }
      setResults(r.data.places);
      setStatus(r.data.places.length ? 'idle' : 'empty');
      setOpen(true);
      setActive(-1);
    }, 450);
    return () => clearTimeout(t);
  }, [q, value]);

  const choose = (p: PlaceInput) => {
    onChange(p);
    setOpen(false);
    setResults([]);
  };

  if (value) {
    return (
      <div className={ui.field}>
        <span>{label}</span>
        <div className={s.chosen}>
          <span title={value.label}>{value.label}</span>
          <button
            type="button"
            className={ui.ghost}
            onClick={() => {
              onChange(null);
              setQ('');
            }}
            aria-label={`Change ${label.toLowerCase()}`}
          >
            Change
          </button>
        </div>
      </div>
    );
  }

  const listId = `${id}-list`;
  return (
    <div className={ui.field}>
      <label htmlFor={id}>{label}</label>
      <div className={s.combo}>
        <input
          id={id}
          className={ui.input}
          role="combobox"
          aria-expanded={open && results.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${id}-o${active}` : undefined}
          aria-invalid={!!error}
          aria-describedby={error || hint ? `${id}-help` : undefined}
          autoComplete="off"
          placeholder={placeholder ?? 'Type a city, town or address'}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            if (e.target.value.trim().length < 3) {
              setResults([]);
              setStatus('idle');
            }
          }}
          onFocus={() => results.length && setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (!results.length) return;
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setOpen(true);
              setActive((a) => Math.min(results.length - 1, a + 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((a) => Math.max(0, a - 1));
            } else if (e.key === 'Enter' && active >= 0) {
              e.preventDefault();
              choose(results[active]);
            } else if (e.key === 'Escape') setOpen(false);
          }}
        />
        {open && results.length > 0 && (
          <ul id={listId} role="listbox" className={s.options} aria-label={`${label} suggestions`}>
            {results.map((p, i) => (
              <li
                key={`${p.lat},${p.lon},${i}`}
                id={`${id}-o${i}`}
                role="option"
                aria-selected={i === active}
                className={s.option}
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(p);
                }}
              >
                {p.label}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div id={`${id}-help`} aria-live="polite">
        {status === 'loading' && <p className={s.hint}>Searching…</p>}
        {status === 'empty' && <p className={s.hint}>No places found. Try a nearby town or add the state.</p>}
        {status === 'error' && <p className={s.fieldError}>{message}</p>}
        {error && <p className={s.fieldError}>{error}</p>}
        {!error && status === 'idle' && hint && <p className={s.hint}>{hint}</p>}
      </div>
    </div>
  );
}
