/**
 * Which settings pages are backed by the server today. The rest are designs without a backend:
 * they show "Coming soon" instead of switches that save nothing or lists of people who aren't real.
 */
const LIVE = new Set(['account', 'account-type', 'blocked', 'privacy', 'profile', 'help']);

const TITLES: Record<string, string> = {
  accessibility: 'Accessibility',
  archiving: 'Archiving and downloading',
  'close-friends': 'Inner circle',
  comments: 'Comments',
  'content-preferences': 'Content preferences',
  'hidden-words': 'Hidden words',
  language: 'Language',
  'like-share-counts': 'Like and share counts',
  messages: 'Messages and story replies',
  muted: 'Muted accounts',
  notifications: 'Notifications',
  'privacy-center': 'Privacy center',
  restricted: 'Restricted accounts',
  sharing: 'Sharing and reuse',
  status: 'Account status',
  'story-location': 'Story and location privacy',
  subscriptions: 'Creator subscriptions',
  'tags-mentions': 'Tags and mentions',
  verified: 'Travora Verified',
  'website-permissions': 'Website permissions',
};

/** The settings page this path points at (`/settings/muted` → `muted`), or null for the hub. */
export function settingsSlug(path: string | null | undefined): string | null {
  const m = path?.match(/^\/settings\/([a-z-]+)\/?$/);
  return m ? m[1] : null;
}

export const isLiveSetting = (slug: string) => LIVE.has(slug);

/** Title for a settings page that isn't available yet, or null when it's live or unknown. */
export function comingSoonTitle(slug: string | null): string | null {
  if (!slug || LIVE.has(slug)) return null;
  return TITLES[slug] ?? null;
}
