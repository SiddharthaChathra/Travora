import { expect, test } from '@playwright/test';
import { resetRateLimits } from './db';
import { PASSWORD, newUsername, trackPageErrors } from './helpers';

// Blocking from a profile, unblocking in Settings, and deleting an account, in a real browser.
test.beforeEach(resetRateLimits);

async function account(browser: import('@playwright/test').Browser) {
  const username = newUsername();
  const context = await browser.newContext();
  const res = await context.request.post('/api/auth/signup', {
    data: { role: 'traveller', travellerType: 'normal', username, email: `${username}@example.test`, password: PASSWORD, fullName: `Smoke ${username}` },
  });
  expect(res.status(), await res.text()).toBe(201);
  return { username, context };
}

test('block someone from their profile, then unblock them in Settings', async ({ browser }) => {
  const me = await account(browser);
  const other = await account(browser);
  const page = await me.context.newPage();
  const errors = trackPageErrors(page);

  await page.goto(`/u/${other.username}`);
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Block' }).click();
  await expect(page.getByRole('heading', { name: `Block @${other.username}?` })).toBeVisible();
  await page.getByRole('dialog', { name: `Block @${other.username}?` }).getByRole('button', { name: 'Block' }).click();

  await expect(page).toHaveURL(/\/settings\/blocked$/);
  await expect(page.getByText(`@${other.username}`)).toBeVisible();

  // The blocked person can't open my profile.
  const theirPage = await other.context.newPage();
  await theirPage.goto(`/u/${me.username}`);
  await expect(theirPage.getByText(/not found|isn’t available|doesn’t exist/i).first()).toBeVisible();

  await page.getByRole('button', { name: 'Unblock' }).click();
  await expect(page.getByText(`Unblocked @${other.username}`)).toBeVisible();
  await expect(page.getByText('You haven’t blocked anyone')).toBeVisible();
  expect(errors).toEqual([]);
});

test('delete my account from Settings → Account', async ({ browser }) => {
  const me = await account(browser);
  const page = await me.context.newPage();
  const errors = trackPageErrors(page);

  await page.goto('/settings/account');
  await expect(page.getByText(`Signed in as @${me.username}`)).toBeVisible();
  await page.getByRole('button', { name: 'Delete account…' }).click();
  const dialog = page.getByRole('dialog', { name: `Delete @${me.username} for good?` });
  await dialog.getByLabel('Your password').fill(PASSWORD);
  const submit = dialog.getByRole('button', { name: 'Delete my account' });
  await expect(submit).toBeDisabled(); // DELETE not typed yet
  await dialog.getByLabel('Type DELETE to confirm').fill('DELETE');
  await submit.click();

  await expect(page).toHaveURL(/\/$/);
  const me2 = await page.request.get('/api/auth/me');
  expect(me2.status()).toBe(401);
  const login = await page.request.post('/api/auth/login', { data: { identifier: me.username, password: PASSWORD } });
  expect(login.status()).toBe(401);
  expect(errors).toEqual([]);
});
