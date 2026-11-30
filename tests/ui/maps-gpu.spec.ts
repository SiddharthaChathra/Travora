import { expect, test } from '@playwright/test';
import { makeAdmin, resetRateLimits } from './db';
import { PASSWORD, newUsername, trackPageErrors } from './helpers';

// Vector maps (MapLibre) only run on a real GPU; headless Chromium defaults to a software
// renderer, which gets the raster fallback instead. Turn the GPU on for these tests.
test.use({ launchOptions: { args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] } });
test.beforeEach(resetRateLimits);

test('vector maps survive their card closing (approve in the review queue)', async ({ page, browser }) => {
  const errors = trackPageErrors(page);
  await page.goto('/signup');
  const hasGpu = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    const renderer = info ? String(gl!.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
    return !!gl && !/swiftshader|llvmpipe|software|basic render/i.test(renderer);
  });
  test.skip(!hasGpu, 'No hardware GPU on this machine; vector maps are not used here.');

  const names = [newUsername(), newUsername()];
  for (const [i, username] of names.entries()) {
    const ctx = await browser.newContext();
    const res = await ctx.request.post('/api/auth/signup', {
      data: {
        role: 'business', username, email: `${username}@example.test`, password: PASSWORD, fullName: 'Map Test',
        businessProfile: { businessType: 'hotel', businessName: `GPU Stay ${i} ${username}`, registrationNumber: 'REG-1', phone: '+91 98450 00000', address: 'Beach Road, Malpe', latitude: 13.3507, longitude: 74.7037, bookingModel: 'direct' },
      },
    });
    expect(res.status()).toBe(201);
    await ctx.close();
  }
  const adminName = newUsername();
  const signup = await page.request.post('/api/auth/signup', {
    data: { role: 'traveller', username: adminName, email: `${adminName}@example.test`, password: PASSWORD, fullName: 'Map Admin' },
  });
  expect(signup.status()).toBe(201);
  await makeAdmin(adminName);

  await page.goto('/admin/verifications');
  for (const [i, username] of names.entries()) {
    const card = page.getByRole('article', { name: `GPU Stay ${i} ${username}` });
    await expect(card.locator('.leaflet-gl-layer')).toBeAttached(); // the vector map is in use
    await card.getByRole('button', { name: 'Approve' }).click();
    await expect(card).toHaveCount(0);
    await page.waitForTimeout(1000); // let any pending animation frames run
  }
  expect(errors).toEqual([]);
});
