import { expect, test, type APIRequestContext, type Browser } from '@playwright/test';
import { insertPost, makeAdmin, resetRateLimits } from './db';
import { PASSWORD, newUsername, trackPageErrors } from './helpers';

// Each test signs up several accounts; keep under the per-IP signup limit.
test.beforeEach(resetRateLimits);

const GSTIN = '29ABCDE1234F1ZW';

async function signupApi(api: APIRequestContext, username: string, extra: Record<string, unknown> = {}) {
  const res = await api.post('/api/auth/signup', {
    data: { role: 'traveller', username, email: `${username}@example.test`, password: PASSWORD, fullName: `Smoke ${username}`, ...extra },
  });
  expect(res.status(), await res.text()).toBe(201);
}

const business = (name: string) => ({
  role: 'business',
  businessProfile: {
    businessType: 'hotel',
    businessName: name,
    registrationNumber: 'REG-12345',
    gstNumber: GSTIN,
    phone: '+91 98450 00000',
    address: 'Beach Road, Malpe, Udupi',
    latitude: 13.3507,
    longitude: 74.7037,
    bookingModel: 'direct',
  },
});

/** A fresh browser context (separate cookies) signed up as a new account. */
async function newAccount(browser: Browser, username: string, extra: Record<string, unknown> = {}) {
  const context = await browser.newContext();
  await signupApi(context.request, username, extra);
  return context;
}

test('public profiles: real counts, badges, privacy lock and follow requests', async ({ browser }) => {
  const privateName = newUsername();
  const creatorName = newUsername();
  const viewerName = newUsername();
  const owner = await newAccount(browser, privateName, { travellerType: 'normal', isPrivate: true });
  const creator = await newAccount(browser, creatorName, { travellerType: 'vlogger' });
  await insertPost(privateName, 'Private sunrise at Kaup');
  await insertPost(creatorName, 'Public vlog teaser');

  const viewer = await newAccount(browser, viewerName);
  const page = await viewer.newPage();
  const errors = trackPageErrors(page);

  // Private traveller: header and real counts are visible, posts are not.
  await page.goto(`/u/${privateName}`);
  await expect(page.getByRole('heading', { name: `Smoke ${privateName}` })).toBeVisible();
  await expect(page.getByText('Traveller', { exact: true })).toBeVisible();
  await expect(page.getByText('This account is private')).toBeVisible();
  await expect(page.locator('main').getByText('1', { exact: true }).first()).toBeVisible(); // 1 post counted
  await page.getByRole('button', { name: 'Follow', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Requested' })).toBeVisible();
  await expect(page.getByText('Your follow request is waiting for approval.')).toBeVisible();

  // Owner approves; the viewer can now see the post.
  const approve = await owner.request.post(`/api/follow-requests/${viewerName}`, { data: { accept: true } });
  expect(approve.status(), await approve.text()).toBeLessThan(300);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Following' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Open post: Private sunrise/ })).toBeVisible();

  // Creator: public, Creator badge, post opens in the viewer.
  await page.goto(`/u/${creatorName}`);
  await expect(page.getByText('Creator', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Open post: Public vlog teaser/ }).click();
  await expect(page.getByRole('dialog').getByText('Public vlog teaser')).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();

  // Unknown account.
  await page.goto('/u/no_such_user_zz9');
  await expect(page.getByRole('heading', { name: 'This account doesn’t exist' })).toBeVisible();
  expect(errors).toEqual([]);

  // Logged out: public profile works, private posts stay hidden (API check).
  const anon = await browser.newContext();
  const res = await anon.request.get(`/api/users/${privateName}/posts`);
  expect(await res.json()).toMatchObject({ locked: true, posts: [] });
  await Promise.all([owner.close(), creator.close(), viewer.close(), anon.close()]);
});

test('business verification: pending → rejected with note → resubmit → approved and badge shown', async ({ browser }) => {
  const bizName = newUsername();
  const adminName = newUsername();
  const biz = await newAccount(browser, bizName, business('Smoke Bay Stay'));
  const admin = await newAccount(browser, adminName);

  // Non-admins can't see the queue.
  expect((await admin.request.get('/api/admin/verifications')).status()).toBe(404);
  await makeAdmin(adminName);

  const bizPage = await biz.newPage();
  const errors = trackPageErrors(bizPage);
  await bizPage.goto('/venture/dashboard');
  await expect(bizPage.getByRole('heading', { name: 'Verification pending' })).toBeVisible();

  // Admin rejects with a reason.
  const adminPage = await admin.newPage();
  await adminPage.goto('/admin/verifications');
  const card = adminPage.getByRole('article', { name: 'Smoke Bay Stay' });
  await expect(card.getByText('Format and check digit OK')).toBeVisible();
  await expect(card.getByRole('link', { name: /Check on the GST portal/ })).toHaveAttribute('href', /gst\.gov\.in/);
  await card.getByRole('button', { name: 'Reject…' }).click();
  await card.getByRole('textbox').fill('The registration number does not match the hotel name.');
  await card.getByRole('button', { name: 'Send back with note' }).click();
  await expect(card.getByText('Sent back with your note.')).toBeVisible();

  // Business sees the note, fixes the details and resubmits.
  await bizPage.reload();
  await expect(bizPage.getByRole('heading', { name: 'We couldn’t verify your business yet' })).toBeVisible();
  await expect(bizPage.getByText('The registration number does not match the hotel name.')).toBeVisible();
  await bizPage.getByRole('link', { name: 'Fix and resubmit' }).click();
  await bizPage.locator('#f-registrationNumber').fill('KA-HOTEL-2026-0042');
  await bizPage.locator('#f-gstNumber').fill('29ABCDE1234F1Z5'); // typo: wrong check character
  await bizPage.getByRole('button', { name: 'Save and resubmit' }).click();
  await expect(bizPage.locator('#e-gstNumber')).toContainText('typo');
  await bizPage.locator('#f-gstNumber').fill(GSTIN);
  await bizPage.getByRole('button', { name: 'Save and resubmit' }).click();
  await expect(bizPage.getByText('Saved and sent for review.')).toBeVisible();

  // Admin approves.
  await adminPage.reload();
  const again = adminPage.getByRole('article', { name: 'Smoke Bay Stay' });
  await expect(again.getByText('KA-HOTEL-2026-0042')).toBeVisible();
  await again.getByRole('button', { name: 'Approve' }).click();
  await expect(again.getByText('Approved. The business has been notified.')).toBeVisible();

  // Verified everywhere: dashboard, public profile badge, notification from "Travora".
  await bizPage.goto('/venture/dashboard');
  await expect(bizPage.getByRole('heading', { name: 'Verified business' })).toBeVisible();
  await bizPage.goto(`/u/${bizName}`);
  await expect(bizPage.getByRole('heading', { name: 'Smoke Bay Stay' })).toBeVisible();
  await expect(bizPage.getByLabel('Verified')).toBeVisible();
  await expect(bizPage.getByText('Beach Road, Malpe, Udupi')).toBeVisible();
  const notes = await (await biz.request.get('/api/notifications')).json();
  expect(notes.notifications[0]).toMatchObject({ type: 'business_verified', actor: { username: 'travora' } });
  expect(errors).toEqual([]);
  await Promise.all([biz.close(), admin.close()]);
});
