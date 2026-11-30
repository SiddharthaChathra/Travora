'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/lib/api-client';
import type { ClientTrip, SharedTrip } from '@/lib/trip/client';
import ui from '@/app/venture/ui.module.css';
import TripView from './TripView';
import s from './trip.module.css';

type Source = { kind: 'own'; id: string } | { kind: 'shared'; token: string };
type State =
  | { status: 'loading' | 'missing' | 'login' }
  | { status: 'error'; message?: string }
  | { status: 'ready'; trip: ClientTrip | SharedTrip };

/** Loads a trip (yours, or shared by link) and handles the loading, missing and error states. */
export default function TripLoader({ source }: { source: Source }) {
  const { user, loading } = useAuth();
  const [state, setState] = useState<State>({ status: 'loading' });
  const key = source.kind === 'own' ? source.id : source.token;
  const needsLogin = source.kind === 'own' && !loading && !user;

  useEffect(() => {
    if (source.kind === 'own' && (loading || !user)) return;
    let cancelled = false;
    const path = source.kind === 'own' ? `/api/trips/${encodeURIComponent(key)}` : `/api/trips/shared/${encodeURIComponent(key)}`;
    apiFetch<{ trip: ClientTrip | SharedTrip }>(path).then((r) => {
      if (cancelled) return;
      if (r.ok) setState({ status: 'ready', trip: r.data.trip });
      else if (r.status === 404 || r.status === 400) setState({ status: 'missing' });
      else if (r.status === 401) setState({ status: 'login' });
      else setState({ status: 'error', message: r.data.message });
    });
    return () => {
      cancelled = true;
    };
  }, [source.kind, key, user, loading]);

  if (state.status === 'ready') return <TripView trip={state.trip} shared={source.kind === 'shared'} />;
  const status = needsLogin ? 'login' : state.status;
  return (
    <main className={s.shell}>
      <Link href="/" className={s.back}>‹ Travora</Link>
      <div className={`${ui.card} ${ui.empty}`} role={status === 'loading' ? 'status' : undefined}>
        {status === 'loading' && <p className={s.hint}>Loading trip…</p>}
        {status === 'missing' && (
          <>
            <strong>Trip not found</strong>
            {source.kind === 'shared' ? 'The person who shared this link may have turned it off.' : 'It may have been deleted, or it belongs to another account.'}
            <Link href="/trip-planner" className={ui.secondary}>Plan a trip</Link>
          </>
        )}
        {status === 'login' && (
          <>
            <strong>Log in to see your trip</strong>
            <Link href="/" className={ui.primary}>Log in</Link>
          </>
        )}
        {state.status === 'error' && !needsLogin && (
          <>
            <strong>Couldn’t load the trip</strong>
            {state.message ?? 'Please check your connection and try again.'}
            <button type="button" className={ui.secondary} onClick={() => window.location.reload()}>Try again</button>
          </>
        )}
      </div>
    </main>
  );
}
