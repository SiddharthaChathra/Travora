import 'server-only';
import { KIND_PREFIX, type CatalogKind, type CatalogPlace } from '@/lib/trip/catalog';
import { haversineKm } from '@/lib/trip/geo';
import type { PlaceInput, TripRequest } from '@/lib/trip/schema';
import { fetchJson } from './fetch';
import { osmPlaces } from './providers/overpass';
import { wikipediaAttractions } from './providers/wikipedia';
import { travoraAgenciesServing, travoraBusinesses } from './travora';

const PER_STOP: Record<CatalogKind, number> = { attraction: 45, food: 25, stay: 15, agency: 8 };

export interface Retrieval {
  catalog: CatalogPlace[];
  /** Plain-language notes about data we couldn't get (shown with the plan). */
  notices: string[];
  /** Must-visit places we couldn't find. */
  missing: string[];
}

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim();

/** Same place from two sources: same Wikidata id, or the same name within 1.5 km. */
function samePlace(a: CatalogPlace, b: CatalogPlace): boolean {
  const qa = /\b(Q\d+)\b/.exec(a.source.recordId ?? '')?.[1];
  const qb = /\b(Q\d+)\b/.exec(b.source.recordId ?? '')?.[1];
  if (qa && qb) return qa === qb;
  const na = norm(a.name);
  const nb = norm(b.name);
  return (na === nb || na.startsWith(nb + ' ') || nb.startsWith(na + ' ')) && haversineKm(a, b) < 1.5;
}

/** Wikipedia gives notable places; OSM adds opening hours and websites for the same places. */
export function mergeAttractions(wiki: CatalogPlace[], osm: CatalogPlace[]): CatalogPlace[] {
  const out = wiki.map((w) => ({ ...w }));
  for (const o of osm) {
    const match = out.find((w) => samePlace(w, o));
    if (match) {
      match.openingHours ??= o.openingHours;
      match.website ??= o.website;
      match.fee ??= o.fee;
      match.wheelchair ??= o.wheelchair;
      if (o.openingHours) match.source = { ...match.source, fields: [...new Set([...(match.source.fields ?? []), 'opening_hours (OpenStreetMap)'])] };
    } else out.push(o);
  }
  return out;
}

async function findByName(name: string, stop: PlaceInput, stopIndex: number): Promise<CatalogPlace | null> {
  const url = `https://en.wikipedia.org/w/api.php?${new URLSearchParams({
    action: 'query',
    format: 'json',
    formatversion: '2',
    generator: 'search',
    gsrsearch: `${name} nearcoord:60km,${stop.lat},${stop.lon}`,
    gsrlimit: '1',
    prop: 'coordinates|description|pageprops',
    ppprop: 'wikibase_item',
    // Coordinates are paginated (10 by default); without this most pages arrive without them.
    colimit: 'max',
  })}`;
  try {
    const { data } = await fetchJson<{ query?: { pages?: { pageid: number; title: string; description?: string; coordinates?: { lat: number; lon: number }[]; pageprops?: { wikibase_item?: string } }[] } }>('wikipedia', url, { timeoutMs: 6000 });
    const p = data.query?.pages?.[0];
    if (!p?.coordinates?.[0]) return null;
    const { lat, lon } = p.coordinates[0];
    const link = `https://en.wikipedia.org/wiki/${encodeURIComponent(p.title.replace(/ /g, '_'))}`;
    return {
      catalogId: '',
      kind: 'attraction',
      stopIndex,
      name: p.title,
      lat,
      lon,
      category: p.description ?? 'Notable place',
      description: p.description,
      wikipedia: link,
      distanceKm: Math.round(haversineKm(stop, { lat, lon }) * 10) / 10,
      source: { provider: 'wikipedia', recordId: p.pageprops?.wikibase_item ?? `enwiki:${p.pageid}`, url: link, retrievedAt: new Date().toISOString(), status: 'listed', fields: ['name', 'location', 'description'] },
    };
  } catch {
    return null;
  }
}

/** Builds the catalogue for every stop. Never throws for a provider outage; it reports it instead. */
export async function retrieve(req: TripRequest, opts: { osmBudgetMs?: number } = {}): Promise<Retrieval> {
  const notices = new Set<string>();
  const perStop = await Promise.all(
    req.stops.map(async (stop, i) => {
      const [wiki, osm, travora, agencies] = await Promise.allSettled([
        wikipediaAttractions(stop, i, req.interests),
        osmPlaces(stop, i, opts.osmBudgetMs ?? 25_000),
        travoraBusinesses(stop, i),
        travoraAgenciesServing(stop, i),
      ]);
      if (wiki.status === 'rejected') notices.add('Wikipedia was unavailable, so fewer sights were considered.');
      if (osm.status === 'rejected') notices.add('OpenStreetMap data was unavailable, so restaurants, stays and opening hours are limited. Try again later for a fuller plan.');
      if (travora.status === 'rejected') {
        console.error('[trip] travora directory failed:', travora.reason);
        notices.add('Travora listings could not be loaded for this plan.');
      }
      const osmAll = osm.status === 'fulfilled' ? osm.value : [];
      // Agencies near the stop, plus agencies anywhere that list this destination.
      const serving = agencies.status === 'fulfilled' ? agencies.value : [];
      const nearby = travora.status === 'fulfilled' ? travora.value : [];
      const t = [...nearby, ...serving.filter((a) => !nearby.some((n) => n.travora?.username === a.travora?.username))];
      const attractions = mergeAttractions(wiki.status === 'fulfilled' ? wiki.value : [], osmAll.filter((p) => p.kind === 'attraction'));
      // Travora listings first, then OSM places that aren't the same business.
      const local = (kind: CatalogKind) => [...t.filter((p) => p.kind === kind), ...osmAll.filter((p) => p.kind === kind && !t.some((x) => samePlace(x, p)))];
      return [
        ...attractions.slice(0, PER_STOP.attraction),
        ...local('food').slice(0, PER_STOP.food),
        ...local('stay').slice(0, PER_STOP.stay),
        ...t.filter((p) => p.kind === 'agency').slice(0, PER_STOP.agency),
      ];
    }),
  );
  const catalog = perStop.flat();

  // Must-visit places: match what we have, otherwise look each one up by name.
  const missing: string[] = [];
  for (const wanted of req.mustVisit) {
    const n = norm(wanted);
    if (catalog.some((p) => norm(p.name).includes(n) || n.includes(norm(p.name)))) continue;
    let found: CatalogPlace | null = null;
    for (let i = 0; i < req.stops.length && !found; i++) found = await findByName(wanted, req.stops[i], i);
    if (found && !catalog.some((p) => samePlace(p, found!))) catalog.push(found);
    else if (!found) missing.push(wanted);
  }

  const counters: Record<CatalogKind, number> = { attraction: 0, food: 0, stay: 0, agency: 0 };
  for (const p of catalog) p.catalogId = `${KIND_PREFIX[p.kind]}${++counters[p.kind]}`;
  return { catalog, notices: [...notices], missing };
}
