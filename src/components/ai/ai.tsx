'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api-client';

let status: Promise<boolean> | null = null;

/** Whether AI features are switched on (checked once per page load). */
export function useAiEnabled() {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let cancelled = false;
    status ??= apiFetch<{ enabled: boolean }>('/api/ai/status').then((r) => r.ok && r.data.enabled);
    status.then((v) => {
      if (!cancelled) setEnabled(v);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return enabled;
}

/** Calls an AI endpoint; returns data or a friendly error message. */
export async function askAi<T>(path: string, json: unknown): Promise<{ ok: true; data: T } | { ok: false; message: string }> {
  const r = await apiFetch<T>(path, { method: 'POST', json });
  if (r.ok) return { ok: true, data: r.data };
  if (r.status === 429) return { ok: false, message: 'You’ve used a lot of AI suggestions this hour. Try again later.' };
  return { ok: false, message: r.data.message || 'AI suggestions are unavailable right now.' };
}

/** Required disclosure on the free Gemini tier. */
export function AiNotice() {
  return (
    <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.45 }}>
      ✨ AI suggestions by Google Gemini. Text you send may be used by Google to improve its products, so don’t include personal details. Always check before
      posting.
    </p>
  );
}

export const Sparkle = () => <span aria-hidden="true">✨</span>;
