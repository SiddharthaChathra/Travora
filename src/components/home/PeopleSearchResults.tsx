'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api-client';

interface Person {
  username: string;
  name: string;
  avatar: string | null;
  kind: string;
}

const isUrl = (v: string | null) => !!v && (/^(https?:)?\/\//.test(v) || v.startsWith('/'));

/** Real people matching the search box (from /api/users/search), shown in the search pop-up. */
export default function PeopleSearchResults({ query, onPick }: { query: string; onPick: (username: string) => void }) {
  const [people, setPeople] = useState<Person[]>([]);
  const [state, setState] = useState<'idle' | 'loading' | 'done'>('idle');
  const term = query.trim();

  useEffect(() => {
    if (term.length < 2) return;
    let alive = true;
    const t = setTimeout(async () => {
      setState('loading');
      const r = await apiFetch<{ people: Person[] }>(`/api/users/search?q=${encodeURIComponent(term)}`);
      if (!alive) return;
      setPeople(r.ok ? r.data.people : []);
      setState('done');
    }, 300);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [term]);

  if (term.length < 2) return <div className="palette-no-results">Type at least 2 letters to find people.</div>;
  if (state !== 'done') return <div className="palette-no-results">Searching…</div>;
  if (people.length === 0) return <div className="palette-no-results">No people found.</div>;
  return (
    <>
      {people.map((p) => (
        <div
          key={p.username}
          className="palette-result-item"
          role="button"
          tabIndex={0}
          onClick={() => onPick(p.username)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') onPick(p.username);
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
            {isUrl(p.avatar) ? (
              <img src={p.avatar!} alt="" style={{ width: 20, height: 20, borderRadius: '50%', objectFit: 'cover' }} />
            ) : (
              <span aria-hidden="true" style={{ width: 20, height: 20, borderRadius: '50%', background: 'var(--primary)', color: '#ffffff', fontSize: 11, fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                {(p.name || p.username).slice(0, 1).toUpperCase()}
              </span>
            )}
            <span className="result-name">
              @{p.username}
              {p.name ? ` (${p.name})` : ''}
            </span>
          </div>
          <span className="result-category" style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{p.kind}</span>
        </div>
      ))}
    </>
  );
}
