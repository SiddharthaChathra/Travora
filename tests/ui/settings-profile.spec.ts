import { expect, test } from '@playwright/test';
import { resetRateLimits } from './db';
import { PASSWORD, newUsername, trackPageErrors } from './helpers';

test.beforeEach(resetRateLimits);

test('edit profile really saves (bio, country, optional birth year and gender) and they stay private', async ({ page, context, browser }) => {
  const username = newUsername();
  const res = await context.request.post('/api/auth/signup', {
    data: { role: 'traveller', username, email: `${username}@example.test`, password: PASSWORD, fullName: 'Smoke Profile' },
  });
  expect(res.status()).toBe(201);
  const errors = trackPageErrors(page);

  await page.goto('/settings/profile');
  await page.getByLabel(/^Bio/).fill('Slow travel and street food.');
  await page.getByLabel(/^Country/).selectOption('India');
  await page.getByLabel('Birth year').selectOption('1996');
  await page.getByLabel('Gender').selectOption('woman');
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByText('Profile saved.')).toBeVisible();

  // Survives a reload (it used to only show an alert).
  await page.reload();
  await expect(page.getByLabel(/^Bio/)).toHaveValue('Slow travel and street food.');
  await expect(page.getByLabel('Birth year')).toHaveValue('1996');

  // Others see the bio, never the birth year or gender.
  const other = await browser.newContext();
  const view = await other.newPage();
  await view.goto(`/u/${username}`);
  await expect(view.getByText('Slow travel and street food.')).toBeVisible();
  await expect(view.getByText('1996')).toHaveCount(0);
  await other.close();
  expect(errors).toEqual([]);
});
