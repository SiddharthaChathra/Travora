import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import type { ZodType } from 'zod';

/** An error whose message is safe to show to the client. */
export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
}

export const badRequest = (message: string, details?: unknown) => new ApiError(400, 'BAD_REQUEST', message, details);
export const unauthorized = (message = 'Please log in to continue.') => new ApiError(401, 'UNAUTHORIZED', message);
export const forbidden = (message = 'You do not have access to this.') => new ApiError(403, 'FORBIDDEN', message);
export const notFound = (message = 'Not found.') => new ApiError(404, 'NOT_FOUND', message);
export const tooManyRequests = () => new ApiError(429, 'RATE_LIMITED', 'Too many requests. Please slow down and try again shortly.');

export function ok<T extends object>(body: T, init?: ResponseInit) {
  return NextResponse.json({ success: true, ...body }, init);
}

/** JSON response carrying every cookie that was set on `cookieSource` (e.g. by startSession). */
export function jsonWithCookies<T extends object>(body: T, cookieSource: NextResponse, init?: ResponseInit) {
  const res = NextResponse.json(body, init);
  for (const cookie of cookieSource.cookies.getAll()) res.cookies.set(cookie);
  return res;
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * CSRF defence in depth (cookies are also SameSite=Lax): state-changing
 * requests must come from our own origin.
 */
export function assertSameOrigin(req: NextRequest) {
  if (SAFE_METHODS.has(req.method)) return;
  const origin = req.headers.get('origin');
  if (!origin) {
    // Browsers always send Origin on cross-site POST/PUT/DELETE, so a missing
    // header means a same-origin request or a non-browser client.
    return;
  }
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    throw forbidden('Invalid request origin.');
  }
  if (originHost !== host) throw forbidden('Cross-site request blocked.');
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Resolves a dynamic route param and rejects anything that isn't a UUID. */
export async function uuidParam(params: Promise<{ id: string }>, label = 'id'): Promise<string> {
  const { id } = await params;
  if (!UUID_RE.test(id)) throw badRequest(`Invalid ${label}.`);
  return id;
}

export function clientIp(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return req.headers.get('x-real-ip') ?? 'unknown';
}

export async function parseJson<T>(req: NextRequest, schema: ZodType<T>): Promise<T> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw badRequest('Request body must be valid JSON.');
  }
  const result = schema.safeParse(body);
  if (!result.success) {
    throw badRequest('Please check the highlighted fields.', result.error.flatten().fieldErrors);
  }
  return result.data;
}

type Handler<C> = (req: NextRequest, ctx: C) => Promise<Response>;

/**
 * Wraps a route handler: enforces same-origin for mutations and turns thrown
 * errors into consistent JSON. Unknown errors are logged server-side and never
 * leak their message (or database details) to the client.
 */
export function route<C = unknown>(handler: Handler<C>): Handler<C> {
  return async (req, ctx) => {
    try {
      assertSameOrigin(req);
      return await handler(req, ctx);
    } catch (err) {
      if (err instanceof ApiError) {
        return NextResponse.json(
          { success: false, error: err.code, message: err.message, details: err.details },
          { status: err.status },
        );
      }
      console.error(`[api] ${req.method} ${req.nextUrl.pathname} failed:`, err);
      return NextResponse.json(
        { success: false, error: 'SERVER_ERROR', message: 'Something went wrong. Please try again.' },
        { status: 500 },
      );
    }
  };
}
