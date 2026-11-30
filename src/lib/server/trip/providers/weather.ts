import 'server-only';
import type { PlanDay, Source } from '@/lib/trip/schema';
import { fetchJson, readCache, writeCache } from '../fetch';

/**
 * Daily forecast from MET Norway Locationforecast 2.0 (free, commercial use allowed with
 * CC BY 4.0 credit, identifying User-Agent required, cache until the Expires header).
 * The forecast covers about 9 days; later trip days get no forecast rather than a guess.
 * https://api.met.no/doc/TermsOfService
 */

interface Point {
  time: string;
  data: {
    instant: { details: { air_temperature?: number } };
    next_1_hours?: { summary: { symbol_code: string }; details?: { precipitation_amount?: number } };
    next_6_hours?: { summary: { symbol_code: string }; details?: { precipitation_amount?: number } };
  };
}

type DayWeather = NonNullable<PlanDay['weather']>;

const SYMBOLS: [RegExp, string][] = [
  [/thunder/, 'Thunderstorms'],
  [/snow|sleet/, 'Snow or sleet'],
  [/heavyrain/, 'Heavy rain'],
  [/rain/, 'Rain showers'],
  [/fog/, 'Fog'],
  // "partlycloudy" also contains "cloudy", so it must be checked first.
  [/partlycloudy|fair/, 'Partly sunny'],
  [/cloudy/, 'Cloudy'],
  [/clearsky/, 'Clear'],
];
const describe = (code: string) => SYMBOLS.find(([re]) => re.test(code))?.[1] ?? 'Mixed';

/**
 * Local date of a UTC timestamp, approximated from longitude (15° per hour). Good enough to
 * bucket hourly forecasts into days without a time-zone database.
 */
const localDate = (iso: string, lon: number) => new Date(Date.parse(iso) + Math.round(lon / 15) * 3600_000).toISOString().slice(0, 10);

export function dailySummaries(points: Point[], lon: number, retrievedAt: string): Record<string, DayWeather> {
  const days: Record<string, { temps: number[]; rain: number; noon?: string; any?: string }> = {};
  for (const p of points) {
    const date = localDate(p.time, lon);
    const d = (days[date] ??= { temps: [], rain: 0 });
    const t = p.data.instant.details.air_temperature;
    if (typeof t === 'number') d.temps.push(t);
    const hourly = p.data.next_1_hours;
    // Hourly steps for the first ~2 days, then 6-hourly: count each period's rain once.
    d.rain += hourly ? hourly.details?.precipitation_amount ?? 0 : p.data.next_6_hours?.details?.precipitation_amount ?? 0;
    const symbol = hourly?.summary.symbol_code ?? p.data.next_6_hours?.summary.symbol_code;
    const localHour = new Date(Date.parse(p.time) + Math.round(lon / 15) * 3600_000).getUTCHours();
    // The day's headline is the midday symbol (12:00 when present, else the first between 11 and 14).
    if (symbol && localHour === 12) d.noon = symbol;
    else if (symbol && localHour >= 11 && localHour <= 14) d.noon ??= symbol;
    if (symbol) d.any ??= symbol;
  }
  const source: Source = {
    provider: 'met_norway',
    url: 'https://api.met.no/',
    retrievedAt,
    status: 'listed',
    fields: ['forecast'],
  };
  const out: Record<string, DayWeather> = {};
  for (const [date, d] of Object.entries(days)) {
    // A day needs points across it (≥4: the 6-hourly steps) to count as a daily forecast.
    if (d.temps.length < 4) continue;
    out[date] = {
      summary: describe(d.noon ?? d.any ?? ''),
      minC: Math.round(Math.min(...d.temps)),
      maxC: Math.round(Math.max(...d.temps)),
      precipitationMm: Math.round(d.rain * 10) / 10,
      source,
    };
  }
  return out;
}

export async function forecast(lat: number, lon: number): Promise<Record<string, DayWeather>> {
  // MET asks for at most 4 decimals; 2 is enough for a city and shares the cache.
  const la = lat.toFixed(2);
  const lo = lon.toFixed(2);
  const key = `met:v1:${la},${lo}`;
  const hit = await readCache<{ points: Point[]; retrievedAt: string }>(key);
  if (hit) return dailySummaries(hit.points, lon, hit.retrievedAt);
  try {
    const { data, headers } = await fetchJson<{ properties: { timeseries: Point[] } }>(
      'met_norway',
      `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${la}&lon=${lo}`,
      { timeoutMs: 8000 },
    );
    const retrievedAt = new Date().toISOString();
    const expires = Date.parse(headers.get('expires') ?? '');
    const ttl = Number.isFinite(expires) ? Math.max(600, Math.round((expires - Date.now()) / 1000)) : 3600;
    await writeCache(key, { points: data.properties.timeseries, retrievedAt }, ttl);
    return dailySummaries(data.properties.timeseries, lon, retrievedAt);
  } catch (e) {
    console.warn('[trip] weather unavailable:', e instanceof Error ? e.message : e);
    return {};
  }
}
