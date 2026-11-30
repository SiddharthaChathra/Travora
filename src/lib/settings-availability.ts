/**
 * Settings pages that aren't available yet show "Coming soon" instead of switches that save
 * nothing. Only paid creator subscriptions remain: they need a payment provider.
 */
const COMING_SOON: Record<string, string> = {
  subscriptions: 'Creator subscriptions',
};

/** The settings page this path points at (`/settings/muted` → `muted`), or null for the hub. */
export function settingsSlug(path: string | null | undefined): string | null {
  const m = path?.match(/^\/settings\/([a-z-]+)\/?$/);
  return m ? m[1] : null;
}

export const isLiveSetting = (slug: string) => !(slug in COMING_SOON);

/** Title for a settings page that isn't available yet, or null when it's live or unknown. */
export function comingSoonTitle(slug: string | null): string | null {
  return slug ? COMING_SOON[slug] ?? null : null;
}
