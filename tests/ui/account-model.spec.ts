import { expect, test } from '@playwright/test';
import { resetRateLimits } from './db';
import { PASSWORD, fillProfileStep, loggedInMarker, newUsername, openApp, signUpTravellerThroughUi, trackPageErrors } from './helpers';

test.beforeAll(resetRateLimits);

test('traveller wizard: blocks until a choice is made, then creates a private Personal account', async ({ page, context }) => {
  const errors = trackPageErrors(page);
  await page.goto('/signup');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('alert').first()).toBeVisible();

  await page.getByRole('button', { name: /I’m a traveller/ }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: /^Personal/ }).click();
  await page.getByRole('button', { name: 'Continue' }).click();

  const username = newUsername();
  await fillProfileStep(page, username);
  await page.locator('#f-isPrivate').check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(loggedInMarker(page)).toBeVisible();

  const me = await (await context.request.get('/api/auth/me')).json();
  expect(me.user).toMatchObject({ username, role: 'traveller', travellerType: 'normal', isPrivate: true });
  expect(errors).toEqual([]);
});

test('username check reports a taken username', async ({ page, request }) => {
  const username = newUsername();
  expect((await request.post('/api/auth/signup', {
    data: { role: 'traveller', username, email: `${username}@example.test`, password: PASSWORD, fullName: 'Taken Name' },
  })).status()).toBe(201);

  await page.goto('/signup');
  await page.getByRole('button', { name: /I’m a traveller/ }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: /^Creator/ }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.locator('#f-username').fill(username);
  await expect(page.getByText(/username is taken/i)).toBeVisible();
});

test('business wizard: requires a map pin, then lands on the business dashboard as pending', async ({ page, context }) => {
  const errors = trackPageErrors(page);
  await page.goto('/signup');
  await page.getByRole('button', { name: /I run a travel business/ }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: /^Hotel or stay/ }).click();
  await page.getByRole('button', { name: 'Continue' }).click();

  await page.locator('#f-businessName').fill('Smoke Stay');
  await page.locator('#f-registrationNumber').fill('REG-12345');
  await page.locator('#f-gstNumber').fill('29ABCDE1234F1ZW');
  await page.locator('#f-businessPhone').fill('+91 98450 00000');
  await page.getByRole('button', { name: 'Continue' }).click();

  // Location step: continuing without a pin is blocked.
  await page.locator('#f-address').fill('Beach Road, Malpe, Udupi');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.locator('#e-latitude')).toBeVisible();

  const map = page.getByRole('application');
  await expect(map.locator('.leaflet-tile-loaded').first()).toBeVisible();
  await map.click();
  await expect(page.locator('#e-latitude')).toHaveCount(0);
  await page.getByRole('button', { name: 'Continue' }).click();

  const username = newUsername();
  await fillProfileStep(page, username, 'Smoke Owner');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/venture\/dashboard/);

  const me = await (await context.request.get('/api/auth/me')).json();
  expect(me.user.role).toBe('business');
  expect(me.user.isPrivate).toBe(false);
  expect(me.user.businessProfile).toMatchObject({ businessType: 'hotel', verificationStatus: 'pending', gstNumber: '29ABCDE1234F1ZW' });
  expect(typeof me.user.businessProfile.latitude).toBe('number');
  expect(errors).toEqual([]);
});

test('switching Personal → Creator → Personal with the confirmations, and the privacy lock', async ({ page, context }) => {
  const errors = trackPageErrors(page);
  await openApp(page);
  await signUpTravellerThroughUi(page, newUsername());
  await expect(loggedInMarker(page)).toBeVisible();

  await page.goto('/settings/account-type');
  await page.getByRole('button', { name: /^Creator/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText(/pending follow requests are approved automatically/i)).toBeVisible();
  await dialog.getByRole('button', { name: 'Switch to Creator' }).click();
  await expect(page.getByText(/now a Creator/i)).toBeVisible();

  // Creator: the privacy toggle is shown but locked, with the reason.
  await page.goto('/settings/privacy');
  const toggle = page.getByRole('switch', { name: 'Private account' });
  await expect(toggle).toBeDisabled();
  await expect(page.getByText(/Creator accounts are always public/)).toBeVisible();

  // Server enforces it too.
  const forced = await context.request.put('/api/user/privacy', { data: { isPrivate: true } });
  expect(forced.status()).toBeGreaterThanOrEqual(400);

  await page.goto('/settings/account-type');
  await page.getByRole('button', { name: /^Personal/ }).click();
  await expect(dialog.getByText(/Keep your profile public, or make it private/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Go private' }).click();
  await expect(page.getByText(/Personal account \(private\)/)).toBeVisible();

  await page.goto('/settings/privacy');
  await expect(toggle).toBeEnabled();
  await expect(toggle).toBeChecked();
  await toggle.locator('xpath=..').click(); // the visible slider (label) a user taps
  await expect(page.getByText('Your account is now public.')).toBeVisible();

  const me = await (await context.request.get('/api/auth/me')).json();
  expect(me.user).toMatchObject({ travellerType: 'normal', isPrivate: false });
  expect(errors).toEqual([]);
});
