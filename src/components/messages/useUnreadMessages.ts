'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api-client';

const POLL_MS = 30_000;

/** Unread direct messages for the signed-in user, refreshed every 30 seconds (0 when signed out). */
export function useUnreadMessages(signedIn: boolean): [number, (n: number) => void] {
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    if (!signedIn) return;
    let alive = true;
    const load = async () => {
      const r = await apiFetch<{ unreadTotal: number }>('/api/messages/conversations');
      if (alive && r.ok) setUnread(r.data.unreadTotal);
    };
    load();
    const t = setInterval(load, POLL_MS);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [signedIn]);
  return [signedIn ? unread : 0, setUnread];
}
