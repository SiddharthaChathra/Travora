/**
 * Offline GSTIN checks (India). A GSTIN is 15 characters:
 *   2-digit state code · 10-character PAN · entity number · 'Z' · check character.
 * The check character is computed from the first 14 (base-36 weighted sum, the
 * official GSTN algorithm), so typos and invented numbers are caught without any API.
 *
 * This proves the number is well-formed, not that it is registered or belongs to this
 * business. That needs a lookup on the GST portal, which has no free API; the admin
 * review screen links to the official search page for a manual check.
 */

const CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const SHAPE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** State/UT codes in use (01–38), plus 97 (other territory) and 99 (centre jurisdiction). */
const isStateCode = (code: number) => (code >= 1 && code <= 38) || code === 97 || code === 99;

export function gstinCheckChar(first14: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const product = CHARS.indexOf(first14[i]) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return CHARS[(36 - (sum % 36)) % 36];
}

export type GstinProblem = 'format' | 'state' | 'checksum';

/** Returns null when the GSTIN is valid, otherwise what is wrong with it. */
export function gstinProblem(raw: string): GstinProblem | null {
  const g = raw.trim().toUpperCase();
  if (!SHAPE.test(g)) return 'format';
  if (!isStateCode(Number(g.slice(0, 2)))) return 'state';
  if (gstinCheckChar(g.slice(0, 14)) !== g[14]) return 'checksum';
  return null;
}

export const GSTIN_MESSAGES: Record<GstinProblem, string> = {
  format: 'Enter a 15-character GSTIN, e.g. 29ABCDE1234F1ZW.',
  state: 'The first two digits must be a valid state code.',
  checksum: 'This GSTIN has a typo: its last character doesn’t match. Please check it.',
};

/** Official public lookup, for manual verification by a reviewer. */
export const GST_PORTAL_SEARCH_URL = 'https://services.gst.gov.in/services/searchtp';
