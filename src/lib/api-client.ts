'use client';

/**
 * Browser API client. Auth lives in httpOnly cookies, so there is no token
 * handling here: on a 401 we refresh the session once and retry.
 */

export interface ApiResult<T = Record<string, unknown>> {
  ok: boolean;
  status: number;
  data: T & { success?: boolean; error?: string; message?: string; details?: Record<string, string[]> };
}

let refreshing: Promise<boolean> | null = null;

/** Single-flight refresh so parallel 401s trigger one rotation, not many. */
export function refreshSession(): Promise<boolean> {
  refreshing ??= fetch('/api/auth/refresh', { method: 'POST', credentials: 'same-origin' })
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

const NO_RETRY = new Set(['/api/auth/refresh', '/api/auth/login', '/api/auth/signup']);

export async function apiFetch<T = Record<string, unknown>>(
  path: string,
  init: RequestInit & { json?: unknown } = {},
): Promise<ApiResult<T>> {
  const { json, ...rest } = init;
  const request = (): Promise<Response> =>
    fetch(path, {
      credentials: 'same-origin',
      ...rest,
      headers: json !== undefined ? { 'Content-Type': 'application/json', ...rest.headers } : rest.headers,
      body: json !== undefined ? JSON.stringify(json) : rest.body,
    });

  let res: Response;
  try {
    res = await request();
    if (res.status === 401 && !NO_RETRY.has(path) && (await refreshSession())) res = await request();
  } catch {
    return { ok: false, status: 0, data: { error: 'NETWORK', message: 'You appear to be offline. Check your connection and try again.' } as ApiResult<T>['data'] };
  }

  let data: ApiResult<T>['data'];
  try {
    data = await res.json();
  } catch {
    data = { error: 'BAD_RESPONSE', message: 'Unexpected response from the server.' } as ApiResult<T>['data'];
  }
  return { ok: res.ok, status: res.status, data };
}

/** Human-readable message for a failed call. */
export const errorMessage = (r: ApiResult, fallback: string) => r.data.message || fallback;
