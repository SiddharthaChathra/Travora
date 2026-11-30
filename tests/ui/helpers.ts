import { expect, type Page } from '@playwright/test';

export const PASSWORD = 'Sm0ke!Test#2026';
export const newUsername = () => `smoke_ui_${Math.random().toString(36).slice(2, 8)}`;

/** Collects uncaught page errors so each test can assert there were none. */
export function trackPageErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  return errors;
}

/** Waits past the ~1.8s splash screen. */
export async function openApp(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('button', { name: /log in|create new account/i }).first()).toBeVisible();
}

export const loggedInMarker = (page: Page) => page.getByRole('button', { name: 'Notifications' }).first();

/** Fills the final "profile" step of the signup wizard. */
export async function fillProfileStep(page: Page, username: string, fullName = 'Smoke UI') {
  await page.locator('#f-fullName').fill(fullName);
  await page.locator('#f-username').fill(username);
  await expect(page.getByText(/is available/i)).toBeVisible();
  await page.locator('#f-email').fill(`${username}@example.test`);
  await page.locator('#f-password').fill(PASSWORD);
  await page.locator('#f-acceptTerms').check();
}

/** Signs up a traveller through the /signup wizard, starting from the login screen. */
export async function signUpTravellerThroughUi(page: Page, username: string, kind: 'Personal' | 'Creator' = 'Personal') {
  await page.getByRole('button', { name: 'Create new account' }).click();
  await expect(page).toHaveURL(/\/signup/);
  await page.getByRole('button', { name: /I’m a traveller/ }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: new RegExp(`^${kind}`) }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await fillProfileStep(page, username);
  await page.getByRole('button', { name: 'Create account' }).click();
}
