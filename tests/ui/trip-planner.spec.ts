import { expect, test, type Page } from '@playwright/test';
import { resetRateLimits } from './db';
import { PASSWORD, newUsername, trackPageErrors } from './helpers';

// The AI trip planner end to end in a real browser: guided form with validation, a real plan
// (real providers + Gemini), editing, sharing by link, and deletion. Phone and desktop.
test.beforeEach(resetRateLimits);
test.setTimeout(300_000);

async function noHorizontalOverflow(page: Page) {
  const [scroll, client] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(scroll, 'page should not scroll sideways').toBeLessThanOrEqual(client + 1);
}

async function choosePlace(page: Page, label: string, query: string) {
  const box = page.getByRole('combobox', { name: label });
  await box.fill(query);
  const option = page.getByRole('option').first();
  await expect(option).toBeVisible({ timeout: 30_000 });
  await option.click();
  await expect(page.getByRole('button', { name: `Change ${label.toLowerCase()}` })).toBeVisible();
}

test('plan, edit, share and delete a trip', async ({ browser }) => {
  const username = newUsername();
  const context = await browser.newContext();
  const signup = await context.request.post('/api/auth/signup', {
    data: { role: 'traveller', travellerType: 'normal', username, email: `${username}@example.test`, password: PASSWORD, fullName: 'Smoke Planner' },
  });
  expect(signup.status(), await signup.text()).toBe(201);
  const page = await context.newPage();
  const errors = trackPageErrors(page);

  await page.goto('/trip-planner');
  await expect(page.getByRole('heading', { name: 'Plan a trip' })).toBeVisible();

  // Step 1: an end date before the start date is refused with a clear message.
  const start = page.getByLabel('Start date');
  const end = page.getByLabel('End date');
  const startValue = await start.inputValue();
  const before = new Date(Date.parse(`${startValue}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  await end.fill(before);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText(/end date must be on or after the start date/i)).toBeVisible();
  const after = new Date(Date.parse(`${startValue}T00:00:00Z`) + 2 * 86_400_000).toISOString().slice(0, 10);
  await end.fill(after);
  await noHorizontalOverflow(page);
  await page.getByRole('button', { name: 'Next', exact: true }).click();

  // Step 2: budget is required.
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText(/enter your total budget/i)).toBeVisible();
  await page.getByLabel('Total budget for everyone').fill('40000');
  await page.getByRole('radio', { name: 'My own car' }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();

  // Step 3: real places from the geocoder.
  await choosePlace(page, 'Starting from', 'Bengaluru');
  await choosePlace(page, 'Destination', 'Udupi Karnataka');
  await noHorizontalOverflow(page);
  await page.getByRole('button', { name: 'Next', exact: true }).click();

  // Step 4: optional preferences, then plan.
  await page.getByRole('button', { name: 'Beaches' }).click();
  await page.getByRole('button', { name: 'Plan my trip' }).click();
  await expect(page.getByText('Planning your trip…')).toBeVisible();
  await expect(page).toHaveURL(/\/trips\/[0-9a-f-]{36}$/, { timeout: 240_000 });

  // The plan: days, a budget, sources.
  await expect(page.getByRole('button', { name: /^Day 1/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Budget' })).toBeVisible();
  await expect(page.getByText(/Itinerary drafted with Google Gemini/)).toBeVisible();
  await noHorizontalOverflow(page);

  // Edit: remove the first removable item on day 2 (confirmation required).
  await page.getByRole('button', { name: /^Day 2/ }).click();
  const titles = page.locator('h3');
  const firstRemove = page.getByRole('button', { name: 'Remove' }).first();
  await expect(firstRemove).toBeVisible();
  const countBefore = await page.getByRole('button', { name: 'Remove' }).count();
  await firstRemove.click();
  await expect(page.getByRole('heading', { name: 'Remove this item?' })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByRole('button', { name: 'Remove' })).toHaveCount(countBefore - 1);
  await expect(titles.first()).toBeVisible();

  // Add my own item with my own cost.
  await page.getByRole('button', { name: '+ Add your own' }).click();
  await page.getByRole('dialog').getByLabel('What').fill('Sunset boat ride');
  await page.getByRole('dialog').getByLabel('Your cost (optional)').fill('1200');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { name: /Sunset boat ride/ })).toBeVisible();
  await expect(page.getByText(/1,200 .*your cost/)).toBeVisible();

  // Share by link; a logged-out visitor can read it but not edit it.
  await page.getByRole('button', { name: 'Create a share link' }).click();
  const link = page.locator('span', { hasText: '/trips/shared/' }).first();
  await expect(link).toBeVisible();
  const url = (await link.textContent())!.trim();
  const anon = await browser.newContext();
  const anonPage = await anon.newPage();
  await anonPage.goto(url);
  await expect(anonPage.getByRole('button', { name: /^Day 1/ })).toBeVisible();
  await expect(anonPage.getByRole('button', { name: 'Remove' })).toHaveCount(0);
  await expect(anonPage.getByRole('button', { name: 'Delete trip' })).toHaveCount(0);
  await anon.close();

  // Delete (confirmation required), then the trip is gone.
  await page.getByRole('button', { name: 'Delete trip' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete trip' }).click();
  await expect(page).toHaveURL(/\/trips$/);
  await expect(page.getByText('No trips yet')).toBeVisible();

  expect(errors).toEqual([]);
  await context.close();
});

test('logged-out visitors are asked to log in, and a guessed share link is not found', async ({ page }) => {
  await page.goto('/trip-planner');
  await expect(page.getByText('Log in to plan a trip')).toBeVisible();
  await page.goto(`/trips/shared/${'a'.repeat(32)}`);
  await expect(page.getByText('Trip not found')).toBeVisible();
});
