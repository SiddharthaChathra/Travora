import { expect, test } from '@playwright/test';
import { insertPost, resetRateLimits } from './db';
import { PASSWORD, newUsername, trackPageErrors } from './helpers';

// The home feed's side panel shows real data only: suggested accounts (Follow is a real follow)
// and the newest real vlogs. No invented people, views or likes.
test.beforeEach(resetRateLimits);

test('side panel: real suggestions with a working follow, and real vlogs', async ({ browser, isMobile }) => {
  test.skip(isMobile, 'The side panel is shown on wide screens only.');
  const creator = newUsername();
  const creatorCtx = await browser.newContext();
  const c = await creatorCtx.request.post('/api/auth/signup', {
    data: { role: 'traveller', travellerType: 'vlogger', username: creator, email: `${creator}@example.test`, password: PASSWORD, fullName: 'Smoke Creator' },
  });
  expect(c.status(), await c.text()).toBe(201);
  const caption = `Sunrise ride to the viewpoint ${creator}`;
  await insertPost(creator, caption, 'vlog');

  const me = newUsername();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const s = await ctx.request.post('/api/auth/signup', {
    data: { role: 'traveller', travellerType: 'normal', username: me, email: `${me}@example.test`, password: PASSWORD, fullName: 'Smoke Viewer' },
  });
  expect(s.status(), await s.text()).toBe(201);
  const page = await ctx.newPage();
  const errors = trackPageErrors(page);
  await page.goto('/');

  // The newest real vlog is listed, with its real like count.
  await expect(page.getByText('Latest travel vlogs')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(caption)).toBeVisible();
  // None of the old invented accounts or numbers.
  await expect(page.getByText(/wanderlust_jenny|stay_luxury_bali|backpacker_sam|nomad_alex|42\.8K views/)).toHaveCount(0);

  // Follow the first real suggestion, and the server agrees.
  await expect(page.getByText('Suggested for you')).toBeVisible();
  const row = page.locator('.instagram-suggested-user-row').first();
  const suggested = (await row.locator('.instagram-suggested-username').textContent())!.trim();
  await row.getByRole('button', { name: /follow/i }).click();
  await expect
    .poll(async () => (await (await ctx.request.get(`/api/users/${suggested}`)).json()).profile.followStatus, { timeout: 15_000 })
    .not.toBe('none');

  expect(errors).toEqual([]);
  await Promise.all([ctx.close(), creatorCtx.close()]);
});
