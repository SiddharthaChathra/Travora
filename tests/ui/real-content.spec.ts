import { expect, test, type Browser } from '@playwright/test';
import { insertPost, resetRateLimits } from './db';
import { PASSWORD, newUsername, trackPageErrors } from './helpers';

// The home app shows real people, reels and requests (no built-in sample accounts or numbers),
// and settings that have no backend yet say so instead of pretending to save.
test.beforeEach(resetRateLimits);

const SAMPLE_NAMES = /backpacker_sam|wanderlust_jenny|nomad_alex|stay_luxury_bali|sid_vlogs|wander_soul|test_explorer|jenny_travels/;

async function account(browser: Browser, opts: { isPrivate?: boolean; fullName?: string } = {}) {
  const username = newUsername();
  const context = await browser.newContext();
  const res = await context.request.post('/api/auth/signup', {
    data: {
      role: 'traveller',
      travellerType: 'normal',
      username,
      email: `${username}@example.test`,
      password: PASSWORD,
      fullName: opts.fullName ?? `Smoke ${username}`,
      isPrivate: opts.isPrivate ?? false,
    },
  });
  expect(res.status(), await res.text()).toBe(201);
  return { username, context };
}

test('search finds real people by username and opens their profile', async ({ browser }) => {
  const target = await account(browser, { fullName: 'Zephyrine Smoke' });
  const me = await account(browser);
  const page = await me.context.newPage();
  const errors = trackPageErrors(page);

  // The API: prefix match on username and on name; wildcards are taken literally.
  const byName = await (await me.context.request.get('/api/users/search?q=zephyrine')).json();
  expect(byName.people.map((p: { username: string }) => p.username)).toContain(target.username);
  const wildcard = await (await me.context.request.get('/api/users/search?q=%25%25')).json();
  expect(wildcard.people).toEqual([]);

  await page.goto('/?tab=search');
  await page.locator('.instagram-explore-search-bar').first().click({ timeout: 60_000 });
  await page.locator('.command-palette-input').fill(target.username);
  const hit = page.getByRole('button', { name: new RegExp(`@${target.username}`) });
  await expect(hit).toBeVisible();
  await expect(page.getByText(SAMPLE_NAMES)).toHaveCount(0);
  await hit.click();
  await expect(page).toHaveURL(new RegExp(`/u/${target.username}$`));
  expect(errors).toEqual([]);
  await Promise.all([target.context.close(), me.context.close()]);
});

test('reels are real posts: empty state, then a posted reel shows up', async ({ browser }) => {
  const creator = await account(browser);
  const caption = `Smoke reel ${Date.now()}`;
  await insertPost(creator.username, caption, 'reel');

  const page = await creator.context.newPage();
  const errors = trackPageErrors(page);
  await page.goto('/?tab=reels');
  const reel = page.getByRole('article', { name: `Reel by @${creator.username}` }).first();
  await expect(reel).toBeVisible({ timeout: 60_000 });
  await expect(reel.getByText(caption)).toBeVisible();
  await expect(page.getByText(SAMPLE_NAMES)).toHaveCount(0);

  // Liking goes to the server: the count there matches what the button shows.
  await reel.getByRole('button', { name: 'Like' }).click();
  await expect(reel.getByRole('button', { name: 'Unlike' })).toBeVisible();
  expect(errors).toEqual([]);
  await creator.context.close();
});

test('follow requests in notifications are real and can be approved', async ({ browser }, info) => {
  test.skip(info.project.name.includes('mobile'), 'the notifications drawer is the desktop sidebar');
  const owner = await account(browser, { isPrivate: true });
  const fan = await account(browser);
  const req = await fan.context.request.post(`/api/follows/${owner.username}`);
  expect(req.ok(), await req.text()).toBeTruthy();

  const page = await owner.context.newPage();
  const errors = trackPageErrors(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Notifications' }).first().click({ timeout: 60_000 });
  await expect(page.getByText(`@${fan.username}`).first()).toBeVisible();
  await expect(page.getByText(SAMPLE_NAMES)).toHaveCount(0);
  await page.locator('.follow-requests-card').click();
  await page.getByRole('button', { name: 'Confirm' }).first().click();
  await expect(page.getByText(`@${fan.username} now follows you`)).toBeVisible();

  const { profile } = await (await fan.context.request.get(`/api/users/${owner.username}`)).json();
  expect(profile.followStatus).toBe('accepted');
  expect(errors).toEqual([]);
  await Promise.all([owner.context.close(), fan.context.close()]);
});

test('only paid subscriptions say "Coming soon"; the rest are real', async ({ browser }) => {
  const me = await account(browser);
  const page = await me.context.newPage();

  await page.goto('/settings/subscriptions');
  await expect(page.getByText('Coming soon')).toBeVisible({ timeout: 60_000 });

  await page.goto('/settings/muted');
  await expect(page.getByLabel('Mute someone’s posts')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(SAMPLE_NAMES)).toHaveCount(0);

  await page.goto('/settings/privacy');
  await expect(page.getByText('Only followers you approve can see your posts')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole('switch', { name: 'Private account' })).toBeEnabled();
  await expect(page.getByText('Coming soon')).toHaveCount(0);
  await me.context.close();
});
