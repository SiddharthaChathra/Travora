import { expect, test } from '@playwright/test';
import { Upload as TusUpload } from 'tus-js-client';
import { resetRateLimits } from './db';
import { PASSWORD, newUsername, trackPageErrors } from './helpers';

// Live streaming isn't built: the Live tab says so honestly and offers "Post a live replay",
// which is a normal video post that the feed plays with a video player.
test.beforeEach(resetRateLimits);

async function signedIn(browser: import('@playwright/test').Browser) {
  const username = newUsername();
  const context = await browser.newContext();
  const res = await context.request.post('/api/auth/signup', {
    data: { role: 'traveller', travellerType: 'normal', username, email: `${username}@example.test`, password: PASSWORD, fullName: `Smoke ${username}` },
  });
  expect(res.status(), await res.text()).toBe(201);
  return { username, context };
}

test('the Live tab is an honest "coming soon" and leads to posting a replay', async ({ browser }) => {
  const { context } = await signedIn(browser);
  const page = await context.newPage();
  const errors = trackPageErrors(page);

  await page.goto('/?tab=live');
  await expect(page.getByRole('heading', { name: 'Live streaming' })).toBeVisible();
  await expect(page.getByText('Coming soon', { exact: true })).toBeVisible();
  // None of the old simulated broadcast remains.
  await expect(page.getByText(/rtmp:\/\/|Encoder streaming active|Concurrent Viewers|Webcam active/)).toHaveCount(0);

  await page.getByRole('button', { name: 'Post a live replay' }).click();
  await expect(page.getByText('Click to upload or drag & drop')).toBeVisible();
  await expect(page.locator('#media-upload-input')).toHaveAttribute('accept', /video\/mp4/);
  expect(errors).toEqual([]);
});

test('a video post (live replay) plays in the home feed', async ({ browser }) => {
  const { context } = await signedIn(browser);
  const page = await context.newPage();
  const errors = trackPageErrors(page);
  const api = context.request;

  // A small MP4-shaped file through the real pipeline (signed slot → resumable upload → complete).
  const mp4 = Buffer.alloc(64 * 1024);
  mp4.set([0, 0, 0, 0x18, ...Buffer.from('ftypisom')]);
  const slotRes = await api.post('/api/upload', { data: { files: [{ name: 'replay.mp4', size: mp4.length, contentType: 'video/mp4' }] } });
  expect(slotRes.status()).toBe(201);
  const slot = (await slotRes.json()).slots[0];
  await new Promise<void>((resolve, reject) => {
    new TusUpload(mp4, {
      endpoint: slot.resumableEndpoint,
      chunkSize: 6 * 1024 * 1024,
      uploadSize: mp4.length,
      uploadDataDuringCreation: true,
      headers: { 'x-signature': slot.token, 'x-upsert': 'false' },
      metadata: { bucketName: slot.bucket, objectName: slot.path, contentType: 'video/mp4', cacheControl: '3600' },
      onError: reject,
      onSuccess: () => resolve(),
    }).start();
  });
  const done = await api.post('/api/upload/complete', { data: { paths: [slot.path] } });
  expect(done.status()).toBe(201);
  const media = (await done.json()).media as { url: string; type: string }[];
  expect(media[0].type).toBe('video');

  const caption = `Live replay from the summit ${Date.now()}`;
  const post = await api.post('/api/posts', { data: { caption, media } });
  expect(post.status()).toBe(201);

  await page.goto('/');
  await expect(page.getByText(caption).first()).toBeVisible();
  const video = page.locator(`video[src="${media[0].url}"]`).first();
  await expect(video).toBeAttached();
  await expect(video).toHaveAttribute('controls', '');
  expect(errors).toEqual([]);
});
