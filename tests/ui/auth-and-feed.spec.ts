import { expect, test } from '@playwright/test';
import { Upload as TusUpload } from 'tus-js-client';
import { resetRateLimits } from './db';
import { PASSWORD, loggedInMarker, newUsername, openApp, signUpTravellerThroughUi, trackPageErrors } from './helpers';

test.beforeAll(resetRateLimits);

test('brand logo and app icons are served', async ({ page, request }) => {
  for (const path of ['/brand/logo-3d.png', '/brand/icon-512.png', '/brand/icon-192.png']) {
    const res = await request.get(path);
    expect(res.status(), path).toBe(200);
    expect(res.headers()['content-type']).toContain('image/png');
  }
  await openApp(page);
  const iconHref = await page.locator('link[rel~="icon"]').first().getAttribute('href');
  expect(iconHref).toContain('/icon.png');
  expect((await request.get(iconHref!)).status()).toBe(200);
  // The still logo is always present (the 3D canvas replaces it only on capable GPUs).
  await expect(page.locator('.logo-container img[alt="Travora"]').first()).toBeAttached();
});

test('login screen renders without page errors', async ({ page }) => {
  const errors = trackPageErrors(page);
  await openApp(page);
  await expect(page.getByPlaceholder('Mobile number, username or email')).toBeVisible();
  await expect(page.getByPlaceholder('Password')).toBeVisible();
  expect(errors).toEqual([]);
});

test('sign up through the UI: session lives only in httpOnly cookies and survives reload', async ({ page, context }) => {
  const errors = trackPageErrors(page);
  await openApp(page);
  await signUpTravellerThroughUi(page, newUsername());
  await expect(loggedInMarker(page)).toBeVisible();

  const cookies = await context.cookies();
  for (const name of ['tv_at', 'tv_rt', 'tv_dev']) {
    expect(cookies.find((c) => c.name === name)?.httpOnly, `${name} must be httpOnly`).toBe(true);
  }
  const storedKeys = await page.evaluate(() => Object.keys(localStorage));
  expect(storedKeys.filter((k) => /token|session/i.test(k))).toEqual([]);

  await page.reload();
  await expect(loggedInMarker(page)).toBeVisible();
  expect(errors).toEqual([]);
});

test('wrong password shows an error; correct password logs in', async ({ page, request }) => {
  const errors = trackPageErrors(page);
  const username = newUsername();
  const created = await request.post('/api/auth/signup', {
    data: { role: 'traveller', username, email: `${username}@example.test`, password: PASSWORD, fullName: 'Smoke Login' },
  });
  expect(created.status()).toBe(201);

  await openApp(page);
  await page.getByPlaceholder('Mobile number, username or email').fill(username);
  await page.getByPlaceholder('Password').fill('Wrong!Pass123');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByText('Incorrect username/email or password.')).toBeVisible();

  await page.getByPlaceholder('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(loggedInMarker(page)).toBeVisible();
  expect(errors).toEqual([]);
});

test('a post with an uploaded photo appears in the feed', async ({ page, context }) => {
  const errors = trackPageErrors(page);
  await openApp(page);
  const username = newUsername();
  await signUpTravellerThroughUi(page, username);
  await expect(loggedInMarker(page)).toBeVisible();

  // Upload a 1x1 PNG exactly like the app does (signed slot → resumable upload → complete),
  // using this browser session's cookies.
  const api = context.request;
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const slotRes = await api.post('/api/upload', { data: { files: [{ name: 'dot.png', size: png.length, contentType: 'image/png' }] } });
  expect(slotRes.status()).toBe(201);
  const slot = (await slotRes.json()).slots[0];
  await new Promise<void>((resolve, reject) => {
    new TusUpload(png, {
      endpoint: slot.resumableEndpoint,
      chunkSize: 6 * 1024 * 1024,
      uploadSize: png.length,
      uploadDataDuringCreation: true,
      headers: { 'x-signature': slot.token, 'x-upsert': 'false' },
      metadata: { bucketName: slot.bucket, objectName: slot.path, contentType: 'image/png', cacheControl: '3600' },
      onError: reject,
      onSuccess: () => resolve(),
    }).start();
  });
  const done = await api.post('/api/upload/complete', { data: { paths: [slot.path] } });
  expect(done.status()).toBe(201);
  const media = (await done.json()).media;

  const caption = `Sunrise from the UI test ${Date.now()}`;
  const post = await api.post('/api/posts', { data: { caption, media: media.map((m: { url: string; type: string }) => ({ url: m.url, type: m.type })) } });
  expect(post.status()).toBe(201);

  await page.reload();
  await expect(page.getByText(caption).first()).toBeVisible();
  await expect(page.locator(`img[src="${media[0].url}"]`).first()).toBeAttached();
  expect(errors).toEqual([]);
});
