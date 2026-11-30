/**
 * Optional demographics. Travellers choose whether to share birth year and gender; businesses
 * only ever see them as anonymous totals (and only when enough people are in a group).
 */

/** Travora is for people aged 13 and over. */
export const MIN_AGE = 13;

export const GENDERS = [
  ['woman', 'Woman'],
  ['man', 'Man'],
  ['non_binary', 'Non-binary'],
  ['other', 'Another identity'],
] as const;
export type Gender = (typeof GENDERS)[number][0];
export const GENDER_LABEL: Record<Gender, string> = Object.fromEntries(GENDERS) as Record<Gender, string>;

export const AGE_BANDS = ['13-17', '18-24', '25-34', '35-44', '45-54', '55+'] as const;
export type AgeBand = (typeof AGE_BANDS)[number];

/** Age band from a birth year (age as of this year; ±1 year is fine for aggregates). */
export function ageBand(birthYear: number | null | undefined, now = new Date()): AgeBand | null {
  if (!birthYear) return null;
  const age = now.getUTCFullYear() - birthYear;
  if (age < MIN_AGE) return null;
  if (age <= 17) return '13-17';
  if (age <= 24) return '18-24';
  if (age <= 34) return '25-34';
  if (age <= 44) return '35-44';
  if (age <= 54) return '45-54';
  return '55+';
}

/** Selectable birth years: oldest 1920, youngest makes the person 13 this year. */
export function birthYearOptions(now = new Date()): number[] {
  const latest = now.getUTCFullYear() - MIN_AGE;
  const years: number[] = [];
  for (let y = latest; y >= 1920; y--) years.push(y);
  return years;
}

/** Groups smaller than this are never shown to businesses, so no one can be singled out. */
export const MIN_GROUP_SIZE = 5;

// ISO 3166-1 alpha-2 codes; names come from the browser/runtime (Intl.DisplayNames).
const ISO =
  'AF AX AL DZ AS AD AO AI AQ AG AR AM AW AU AT AZ BS BH BD BB BY BE BZ BJ BM BT BO BQ BA BW BV BR IO BN BG BF BI CV KH CM CA KY CF TD CL CN CX CC CO KM CG CD CK CR CI HR CU CW CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FK FO FJ FI FR GF PF TF GA GM GE DE GH GI GR GL GD GP GU GT GG GN GW GY HT HM VA HN HK HU IS IN ID IR IQ IE IM IL IT JM JP JE JO KZ KE KI KP KR KW KG LA LV LB LS LR LY LI LT LU MO MG MW MY MV ML MT MH MQ MR MU YT MX FM MD MC MN ME MS MA MZ MM NA NR NP NL NC NZ NI NE NG NU NF MK MP NO OM PK PW PS PA PG PY PE PH PN PL PT PR QA RE RO RU RW BL SH KN LC MF PM VC WS SM ST SA SN RS SC SL SG SX SK SI SB SO ZA GS SS ES LK SD SR SJ SE CH SY TW TJ TZ TH TL TG TK TO TT TN TR TM TC TV UG UA AE GB US UM UY UZ VU VE VN VG VI WF EH YE ZM ZW'.split(' ');

let cached: string[] | null = null;
/** Country names in English, India first (most of Travora's users), then alphabetical. */
export function countryNames(): string[] {
  if (cached) return cached;
  const dn = new Intl.DisplayNames(['en'], { type: 'region' });
  const names = ISO.map((c) => dn.of(c) ?? c).filter((n, i, a) => a.indexOf(n) === i).sort((a, b) => a.localeCompare(b));
  cached = ['India', ...names.filter((n) => n !== 'India')];
  return cached;
}
