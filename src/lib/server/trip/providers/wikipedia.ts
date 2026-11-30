import 'server-only';
import { haversineKm } from '@/lib/trip/geo';
import type { CatalogPlace } from '@/lib/trip/catalog';
import type { TripRequest } from '@/lib/trip/schema';
import { cached, fetchJson } from '../fetch';

/**
 * Notable places near a destination from English Wikipedia (MediaWiki Action API).
 * Fast and reliable; titles link to the article, short descriptions come from Wikidata (CC0).
 * Two searches run together: nearby articles (geosearch, ≤10 km) and a keyword search up to
 * 40 km for day-trip sights. Non-attractions (schools, roads, constituencies…) are filtered out.
 * API etiquette: identifying User-Agent, serial requests, results cached for 7 days.
 */

const API = 'https://en.wikipedia.org/w/api.php';
const TTL = 7 * 24 * 3600;

interface WikiPage {
  pageid: number;
  title: string;
  description?: string;
  coordinates?: { lat: number; lon: number }[];
  pageprops?: { wikibase_item?: string };
}

const BASE_KEYWORDS = ['temple', 'fort', 'palace', 'museum', 'waterfall', 'lake', 'hill', 'sanctuary', 'garden', 'beach', 'park', 'monument', 'viewpoint', 'market'];
const INTEREST_KEYWORDS: Partial<Record<TripRequest['interests'][number], string[]>> = {
  trekking: ['trek', 'peak', 'trail'],
  wildlife: ['national park', 'wildlife', 'zoo'],
  heritage: ['heritage', 'ruins', 'cave'],
  spiritual: ['church', 'mosque', 'monastery', 'shrine'],
  adventure: ['rafting', 'paragliding'],
  shopping: ['bazaar', 'mall'],
  mountains: ['pass', 'peak'],
  beaches: ['island', 'beach'],
};

/** Descriptions that are not places a traveller visits. */
const NOT_ATTRACTION =
  /\b(school|college|university|hospital|constituency|road|street|avenue|suburb|neighbou?rhood|locality|railway station|bus station|metro station|airport|diocese|district|taluk|tehsil|village in|town in|city in|place in|human settlement|census town|river|company|bank|institute|office|siege|battle|monarchy|dynasty|sultan|politician|former|ward|panchayat|bridge|apartment|residential|hotel in|restaurant in|bus stand|junction|flyover|circle)\b/i;

export function isAttraction(p: Pick<WikiPage, 'title' | 'description'>): boolean {
  if (!p.description) return true; // unknown; the model decides from the title
  return !NOT_ATTRACTION.test(p.description);
}

async function query(params: Record<string, string>): Promise<WikiPage[]> {
  const url = `${API}?${new URLSearchParams({
    action: 'query',
    format: 'json',
    formatversion: '2',
    prop: 'coordinates|description|pageprops',
    ppprop: 'wikibase_item',
    // Coordinates are paginated (10 by default); without this most pages arrive without them.
    colimit: 'max',
    coprimary: 'primary',
    maxlag: '5',
    ...params,
  })}`;
  const { data } = await fetchJson<{ query?: { pages?: WikiPage[] } }>('wikipedia', url, { timeoutMs: 8000 });
  return data.query?.pages ?? [];
}

export async function wikipediaAttractions(center: { lat: number; lon: number }, stopIndex: number, interests: TripRequest['interests']): Promise<CatalogPlace[]> {
  const keywords = [...new Set([...BASE_KEYWORDS, ...interests.flatMap((i) => INTEREST_KEYWORDS[i] ?? [])])];
  const key = `wiki:v2:${center.lat.toFixed(3)},${center.lon.toFixed(3)}:${keywords.length}:${[...interests].sort().join(',')}`;
  const pages = await cached(key, TTL, async () => {
    const [near, far] = await Promise.allSettled([
      query({ generator: 'geosearch', ggscoord: `${center.lat}|${center.lon}`, ggsradius: '10000', ggslimit: '100' }),
      query({ generator: 'search', gsrsearch: `nearcoord:40km,${center.lat},${center.lon} ${keywords.join(' OR ')}`, gsrlimit: '50' }),
    ]);
    if (near.status === 'rejected' && far.status === 'rejected') throw near.reason;
    const byId = new Map<number, WikiPage>();
    // The keyword search is relevance-ranked, so it goes first.
    for (const r of [far, near]) if (r.status === 'fulfilled') for (const p of r.value) if (!byId.has(p.pageid)) byId.set(p.pageid, p);
    return [...byId.values()];
  });

  const retrievedAt = new Date().toISOString();
  return pages
    .filter((p) => p.coordinates?.[0] && isAttraction(p))
    .slice(0, 70)
    .map((p) => {
      const { lat, lon } = p.coordinates![0];
      const url = `https://en.wikipedia.org/wiki/${encodeURIComponent(p.title.replace(/ /g, '_'))}`;
      return {
        catalogId: '',
        kind: 'attraction' as const,
        stopIndex,
        name: p.title,
        lat,
        lon,
        category: p.description ?? 'Notable place',
        description: p.description,
        wikipedia: url,
        distanceKm: Math.round(haversineKm(center, { lat, lon }) * 10) / 10,
        source: {
          provider: 'wikipedia' as const,
          recordId: p.pageprops?.wikibase_item ?? `enwiki:${p.pageid}`,
          url,
          retrievedAt,
          status: 'listed' as const,
          fields: ['name', 'location', 'description'],
        },
      };
    });
}
