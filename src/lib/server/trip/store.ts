import 'server-only';
import { randomBytes } from 'crypto';
import type { CatalogPlace } from '@/lib/trip/catalog';
import type { TripPlan, TripRequest } from '@/lib/trip/schema';
import { townLabel } from '@/lib/trip/skeleton';
import { recordEvent } from '../business';
import { db, must } from '../db';
import { ApiError, notFound } from '../http';

/**
 * Saved trips. Every read and write is scoped to the owner in the query itself; a trip that
 * isn't yours is "not found" (never "forbidden"), so ids can't be probed. Shared trips are
 * read only through an unguessable 192-bit token and never appear in lists or search.
 */

export interface TripRow {
  id: string;
  owner_id: string;
  title: string;
  start_date: string;
  end_date: string;
  request: TripRequest;
  plan: TripPlan;
  catalog: CatalogPlace[];
  visibility: 'private' | 'link';
  share_token: string | null;
  version: number;
  created_at: string;
  updated_at: string;
}

const MAX_TRIPS_PER_USER = 100;

export async function createTrip(ownerId: string, req: TripRequest, plan: TripPlan, catalog: CatalogPlace[]): Promise<TripRow> {
  const { count } = await db().from('trips').select('id', { count: 'exact', head: true }).eq('owner_id', ownerId);
  if ((count ?? 0) >= MAX_TRIPS_PER_USER) throw new ApiError(409, 'TOO_MANY_TRIPS', `You can keep up to ${MAX_TRIPS_PER_USER} trips. Delete an old one to save a new plan.`);
  return must(
    await db()
      .from('trips')
      .insert({ owner_id: ownerId, title: plan.title.slice(0, 120), start_date: req.startDate, end_date: req.endDate, request: req, plan, catalog })
      .select('*')
      .single(),
  ) as TripRow;
}

export async function ownTrip(ownerId: string, id: string): Promise<TripRow> {
  const row = must(await db().from('trips').select('*').eq('id', id).eq('owner_id', ownerId).maybeSingle()) as TripRow | null;
  if (!row) throw notFound('Trip not found.');
  return row;
}

export async function listTrips(ownerId: string) {
  return must(
    await db().from('trips').select('id, title, start_date, end_date, visibility, updated_at, plan->budget->total, plan->budget->currency, plan->stops').eq('owner_id', ownerId).order('updated_at', { ascending: false }).limit(MAX_TRIPS_PER_USER),
  ) as { id: string; title: string; start_date: string; end_date: string; visibility: string; updated_at: string; total: number; currency: string; stops: { label: string }[] }[];
}

/** Saves only if nobody changed the trip since `version` (two tabs can't overwrite each other). */
export async function saveTrip(ownerId: string, id: string, version: number, patch: Partial<Pick<TripRow, 'plan' | 'request' | 'catalog' | 'title' | 'start_date' | 'end_date'>>): Promise<TripRow> {
  const row = must(
    await db()
      .from('trips')
      .update({ ...patch, version: version + 1 })
      .eq('id', id)
      .eq('owner_id', ownerId)
      .eq('version', version)
      .select('*')
      .maybeSingle(),
  ) as TripRow | null;
  if (!row) {
    await ownTrip(ownerId, id); // 404 if it's gone or not yours
    throw new ApiError(409, 'VERSION_CONFLICT', 'This trip changed in another tab or device. Reload to see the latest version.');
  }
  return row;
}

export async function setVisibility(ownerId: string, id: string, visibility: 'private' | 'link'): Promise<TripRow> {
  // A new token every time sharing is turned on, so a revoked link stays dead.
  const share_token = visibility === 'link' ? randomBytes(24).toString('base64url') : null;
  const row = must(await db().from('trips').update({ visibility, share_token }).eq('id', id).eq('owner_id', ownerId).select('*').maybeSingle()) as TripRow | null;
  if (!row) throw notFound('Trip not found.');
  return row;
}

export async function deleteTrip(ownerId: string, id: string) {
  const rows = must(await db().from('trips').delete().eq('id', id).eq('owner_id', ownerId).select('id')) as { id: string }[];
  if (!rows.length) throw notFound('Trip not found.');
}

export async function sharedTrip(token: string): Promise<TripRow> {
  if (!/^[A-Za-z0-9_-]{24,64}$/.test(token)) throw notFound('Trip not found.');
  const row = must(await db().from('trips').select('*').eq('share_token', token).eq('visibility', 'link').maybeSingle()) as TripRow | null;
  if (!row) throw notFound('Trip not found.');
  return row;
}

/** What the owner's browser gets. */
export const toClientTrip = (r: TripRow) => ({
  id: r.id,
  title: r.title,
  startDate: r.start_date,
  endDate: r.end_date,
  request: r.request,
  plan: r.plan,
  catalog: r.catalog,
  visibility: r.visibility,
  shareToken: r.share_token,
  version: r.version,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

/**
 * The starting point may be a home address: shared copies name only the town, round its
 * coordinates to ~10 km, and drop route links that start or end there.
 */
export function redactOrigin(plan: TripPlan): TripPlan {
  const town = townLabel(plan.origin.label);
  const round = (n: number) => Math.round(n * 10) / 10;
  return {
    ...plan,
    origin: { label: town, lat: round(plan.origin.lat), lon: round(plan.origin.lon) },
    // Journey labels already use the town; only the exact route links point at home.
    intercity: plan.intercity.map((j) =>
      j.fromLabel === town || j.toLabel === town ? { ...j, links: j.links.filter((l) => !l.url.includes('openstreetmap.org/directions')) } : j,
    ),
  };
}

/** What anyone with a share link gets: the plan only (no request notes, no catalogue, no owner). */
export const toSharedTrip = (r: TripRow) => ({
  title: r.title,
  startDate: r.start_date,
  endDate: r.end_date,
  plan: redactOrigin(r.plan),
  travellers: r.request.adults + r.request.children,
});

/** Travora businesses used in a plan (as stops, meals or stays), by username. */
export function travoraUsernames(plan: TripPlan): Set<string> {
  const out = new Set<string>();
  for (const d of plan.days) for (const i of d.items) if (i.place?.travora) out.add(i.place.travora.username);
  for (const s of plan.stays) if (s.place?.travora) out.add(s.place.travora.username);
  for (const a of plan.agencies ?? []) if (a.travora) out.add(a.travora.username);
  return out;
}

/**
 * Counts an "appearance in an AI trip plan" for each Travora business a plan newly includes
 * (business analytics). Anonymous: no traveller or trip id is stored. Never throws.
 */
export async function recordPlanAppearances(plan: TripPlan, before?: TripPlan) {
  try {
    const already = before ? travoraUsernames(before) : new Set<string>();
    const fresh = [...travoraUsernames(plan)].filter((u) => !already.has(u));
    if (!fresh.length) return;
    const { data } = await db().from('users').select('id, username').in('username', fresh).eq('role', 'business');
    await Promise.all((data ?? []).map((u: { id: string }) => recordEvent(u.id, 'ai_plan_appearance')));
  } catch (e) {
    console.error('[trip] recording plan appearances failed:', e);
  }
}
