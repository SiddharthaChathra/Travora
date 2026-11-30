/**
 * OpenStreetMap `opening_hours` — the common subset (pure).
 *
 * Understood: "24/7"; rules separated by ";" with optional weekday selectors
 * ("Mo-Fr", "Sa,Su", "Tu-Su") and time ranges ("09:00-17:00", "10:00-13:00,14:00-18:00",
 * "18:00-02:00"), or "off"/"closed". Later rules replace earlier ones for the days they name.
 * Anything else (months, holidays, sunrise, week numbers, comments) gives `null`: we then tell
 * the traveller to confirm the hours rather than guess.
 * Spec: https://wiki.openstreetmap.org/wiki/Key:opening_hours/specification
 */
import type { HoursCheck } from './schema';

/** Minutes from midnight; an interval can end after 24:00 when it crosses midnight. */
export type Interval = [number, number];
/** Index 0 = Monday … 6 = Sunday. */
export type WeekHours = Interval[][];

const DAY_CODES = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const TIME_RANGE = /^([01]?\d|2[0-4]):([0-5]\d)-([01]?\d|2\d):([0-5]\d)\+?$/;

const toMin = (h: string, m: string) => Number(h) * 60 + Number(m);

function parseDays(sel: string): number[] | null {
  const out = new Set<number>();
  for (const part of sel.split(',')) {
    const range = part.split('-');
    if (range.length === 1) {
      const i = DAY_CODES.indexOf(range[0]);
      if (i < 0) return null;
      out.add(i);
    } else if (range.length === 2) {
      const a = DAY_CODES.indexOf(range[0]);
      const b = DAY_CODES.indexOf(range[1]);
      if (a < 0 || b < 0) return null;
      for (let i = a; ; i = (i + 1) % 7) {
        out.add(i);
        if (i === b) break;
      }
    } else return null;
  }
  return [...out];
}

function parseTimes(sel: string): Interval[] | null {
  const out: Interval[] = [];
  for (const part of sel.split(',')) {
    const m = TIME_RANGE.exec(part.trim());
    if (!m) return null;
    const start = toMin(m[1], m[2]);
    let end = toMin(m[3], m[4]);
    if (end <= start) end += 24 * 60; // crosses midnight
    out.push([start, end]);
  }
  return out;
}

export function parseOpeningHours(raw: string | null | undefined): WeekHours | null {
  if (!raw) return null;
  const text = raw.trim();
  if (!text || text.length > 300) return null;
  if (text === '24/7') return Array.from({ length: 7 }, () => [[0, 24 * 60] as Interval]);

  const week: (Interval[] | undefined)[] = Array(7).fill(undefined);
  for (const ruleRaw of text.split(';')) {
    const rule = ruleRaw.trim();
    if (!rule) continue;
    const tokens = rule.split(/\s+/);
    let days: number[] = [0, 1, 2, 3, 4, 5, 6];
    let i = 0;
    if (/^(Mo|Tu|We|Th|Fr|Sa|Su)/.test(tokens[0])) {
      const d = parseDays(tokens[0]);
      if (!d) return null;
      days = d;
      i = 1;
    }
    const rest = tokens.slice(i).join(' ');
    let intervals: Interval[];
    if (rest === 'off' || rest === 'closed') intervals = [];
    else if (rest === '' && i === 1) return null; // "Mo-Fr" with no times: ambiguous
    else {
      const t = parseTimes(rest.replace(/\s+/g, ''));
      if (!t) return null;
      intervals = t;
    }
    for (const d of days) week[d] = intervals;
  }
  // Days no rule mentions are closed (OSM semantics).
  return week.map((w) => w ?? []);
}

/** Weekday index (Mon = 0) of an ISO date. */
export const weekdayIndex = (isoDate: string) => (new Date(`${isoDate}T00:00:00Z`).getUTCDay() + 6) % 7;

export const hhmmToMin = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};
export const minToHhmm = (n: number) => {
  const v = ((Math.round(n) % 1440) + 1440) % 1440;
  return `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`;
};

/** Is a visit from `start` for `durationMin` on `isoDate` inside the opening hours? */
export function checkHours(week: WeekHours | null, isoDate: string, start: string, durationMin: number): HoursCheck {
  if (!week) return 'unknown';
  const d = weekdayIndex(isoDate);
  const s = hhmmToMin(start);
  const e = s + durationMin;
  // Today's intervals, plus yesterday's that ran past midnight.
  const prev = week[(d + 6) % 7].filter(([, b]) => b > 1440).map(([a, b]) => [a - 1440, b - 1440] as Interval);
  const fits = [...week[d], ...prev].some(([a, b]) => s >= a && e <= b);
  return fits ? 'open' : 'closed';
}

/** The first opening time on that day at or after `fromMin` that fits the visit, if any. */
export function nextFit(week: WeekHours | null, isoDate: string, fromMin: number, durationMin: number): number | null {
  if (!week) return null;
  const intervals = [...week[weekdayIndex(isoDate)]].sort((x, y) => x[0] - y[0]);
  for (const [a, b] of intervals) {
    const s = Math.max(a, fromMin);
    if (s + durationMin <= b) return s;
  }
  return null;
}

/** Travora businesses store hours as { mon: [["09:00","17:00"]], … }. */
export function fromBusinessHours(hours: Partial<Record<'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun', [string, string][]>> | null | undefined): WeekHours | null {
  if (!hours || typeof hours !== 'object') return null;
  const keys = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
  // No intervals on any day means the business hasn't set hours (not "closed all week").
  if (!keys.some((k) => Array.isArray(hours[k]) && hours[k]!.length > 0)) return null;
  return keys.map((k) =>
    (hours[k] ?? []).map(([a, b]) => {
      const s = hhmmToMin(a);
      let e = hhmmToMin(b);
      if (e <= s) e += 1440;
      return [s, e] as Interval;
    }),
  );
}

/** Back to OSM text (for display and storage). */
export function toOsmText(week: WeekHours): string {
  return week
    .map((iv, d) => `${DAY_CODES[d]} ${iv.length ? iv.map(([a, b]) => `${minToHhmm(a)}-${minToHhmm(b)}`).join(',') : 'off'}`)
    .join('; ');
}
