import { expect, test, type Browser } from '@playwright/test';
import { insertPost, makeAdmin, resetRateLimits, stopTestPromotions } from './db';
import { PASSWORD, newUsername, trackPageErrors } from './helpers';

test.beforeEach(resetRateLimits);

async function account(browser: Browser, extra: Record<string, unknown> = {}) {
  const username = newUsername();
  const context = await browser.newContext();
  const res = await context.request.post('/api/auth/signup', {
    data: { role: 'traveller', username, email: `${username}@example.test`, password: PASSWORD, fullName: `Smoke ${username}`, ...extra },
  });
  expect(res.status(), await res.text()).toBe(201);
  return { username, context };
}

const business = (name: string) => ({
  role: 'business',
  businessProfile: {
    businessType: 'hotel', businessName: name, registrationNumber: 'REG-1', phone: '+91 98450 00000',
    address: 'Beach Road, Malpe, Udupi', latitude: 13.3507, longitude: 74.7037, bookingModel: 'direct',
  },
});

test('business fills its profile; travellers see it and send an enquiry that gets a reply', async ({ browser }) => {
  const biz = await account(browser, business('Smoke Tide Stay'));
  const trav = await account(browser);
  const bizPage = await biz.context.newPage();
  const errors = trackPageErrors(bizPage);

  // Profile content and a room, through the business UI.
  await bizPage.goto('/venture/profile');
  await bizPage.getByLabel(/Description/).fill('Quiet rooms facing the sea.');
  await bizPage.getByRole('button', { name: 'Free Wi-Fi' }).click();
  await bizPage.getByRole('button', { name: 'Save profile' }).click();
  await expect(bizPage.getByText('Saved. Travellers see this on your profile now.')).toBeVisible();
  await bizPage.getByRole('button', { name: '+ Add room' }).click();
  const dialog = bizPage.getByRole('dialog');
  await dialog.getByLabel('Name').fill('Sea-view double');
  await dialog.getByLabel('Price from (₹)').fill('3200');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(bizPage.getByText('₹3,200 per night').or(bizPage.getByText('from ₹3,200 per night'))).toBeVisible();

  // Traveller sees it and enquires about the room.
  const travPage = await trav.context.newPage();
  const travErrors = trackPageErrors(travPage);
  await travPage.goto(`/u/${biz.username}`);
  await expect(travPage.getByText('Quiet rooms facing the sea.')).toBeVisible();
  await expect(travPage.getByText('✓ Free Wi-Fi')).toBeVisible();
  await travPage.getByRole('article').filter({ hasText: 'Sea-view double' }).getByRole('button', { name: 'Enquire →' }).click();
  const enquiry = travPage.getByRole('dialog');
  await expect(enquiry.getByText('About: Sea-view double')).toBeVisible();
  await enquiry.getByLabel('Message').fill('Free on Friday for two nights?');
  await enquiry.getByRole('button', { name: 'Send enquiry' }).click();
  await expect(enquiry.getByRole('heading', { name: 'Enquiry sent' })).toBeVisible();

  // Business replies from the inbox.
  await bizPage.goto('/venture/enquiries');
  const card = bizPage.getByRole('listitem').filter({ hasText: 'Free on Friday for two nights?' });
  await expect(card.getByText('About: Sea-view double')).toBeVisible();
  await card.getByLabel('Reply').fill('Yes, the room is free. See you Friday!');
  await card.getByRole('button', { name: 'Send reply' }).click();
  await expect(bizPage.getByText('No new enquiries')).toBeVisible();

  // Traveller sees the reply.
  await travPage.goto('/enquiries');
  await expect(travPage.getByText('Yes, the room is free. See you Friday!')).toBeVisible();
  expect(errors).toEqual([]);
  expect(travErrors).toEqual([]);
  await Promise.all([biz.context.close(), trav.context.close()]);
});

test('reviews: traveller rates with stars, business replies, profile shows both', async ({ browser }) => {
  const biz = await account(browser, business('Smoke Palm Stay'));
  const trav = await account(browser);
  const travPage = await trav.context.newPage();
  const errors = trackPageErrors(travPage);

  await travPage.goto(`/u/${biz.username}`);
  await travPage.getByRole('button', { name: 'Write a review' }).click();
  const dialog = travPage.getByRole('dialog');
  await dialog.getByRole('radio', { name: /^4 stars/ }).click();
  await dialog.getByLabel(/Your review/).fill('Clean rooms and a lovely garden breakfast.');
  await dialog.getByRole('button', { name: 'Post review' }).click();
  await expect(travPage.getByText('Clean rooms and a lovely garden breakfast.')).toBeVisible();
  await expect(travPage.getByRole('button', { name: 'Edit your review' })).toBeVisible();

  const bizPage = await biz.context.newPage();
  await bizPage.goto('/venture/reviews');
  await bizPage.getByLabel('Your public reply').fill('Thank you, come back soon!');
  await bizPage.getByRole('button', { name: 'Post reply' }).click();
  await expect(bizPage.getByText('Thank you, come back soon!')).toBeVisible();

  await travPage.reload();
  await expect(travPage.getByText(/Reply from Smoke Palm Stay/)).toBeVisible();
  await expect(travPage.getByText('Thank you, come back soon!')).toBeVisible();
  expect(errors).toEqual([]);
  await Promise.all([biz.context.close(), trav.context.close()]);
});

test('a promoted post shows a "Promoted" label and button in a traveller’s feed', async ({ browser }) => {
  const biz = await account(browser, business('Smoke Reef Stay'));
  const admin = await account(browser);
  await makeAdmin(admin.username);
  const me = await (await biz.context.request.get('/api/auth/me')).json();
  expect((await admin.context.request.post(`/api/admin/verifications/${me.user.id}`, { data: { decision: 'approve' } })).status()).toBe(200);
  const caption = `Sunset from our reef deck ${biz.username}`; // unique: other runs may have live promotions too
  await insertPost(biz.username, caption);
  await stopTestPromotions();

  const bizPage = await biz.context.newPage();
  await bizPage.goto('/venture/promotions');
  const row = bizPage.getByRole('listitem').filter({ hasText: caption });
  await row.getByRole('button', { name: 'Promote' }).click();
  await expect(row.getByText(/Promoted until/)).toBeVisible();

  const trav = await account(browser);
  try {
    const page = await trav.context.newPage();
    await page.goto('/');
    const post = page.locator('.post-card').filter({ hasText: caption });
    await expect(post.getByText('Promoted', { exact: true })).toBeVisible();
    await expect(post.getByRole('link', { name: /Enquire/ })).toHaveAttribute('href', `/u/${biz.username}?action=enquire`);

    // Stopping it from the business's screen works.
    await bizPage.reload();
    await bizPage.getByRole('listitem').filter({ hasText: caption }).getByRole('button', { name: 'Stop promotion' }).click();
    await expect(bizPage.getByRole('listitem').filter({ hasText: caption }).getByRole('button', { name: 'Promote' })).toBeVisible();
  } finally {
    // Even if a check failed: a leftover promotion would take the feed's promoted slot from later tests.
    await stopTestPromotions();
  }
  await Promise.all([biz.context.close(), admin.context.close(), trav.context.close()]);
});
