import { expect, test, type Browser } from '@playwright/test';
import { resetRateLimits } from './db';
import { PASSWORD, newUsername, trackPageErrors } from './helpers';

// Direct messages run on real data: start a chat from a profile, send, see it unread on the
// other side, reply. No built-in sample contacts or automatic replies.
test.beforeEach(resetRateLimits);

async function account(browser: Browser, viewport?: { width: number; height: number }) {
  const username = newUsername();
  const context = await browser.newContext(viewport ? { viewport } : {});
  const res = await context.request.post('/api/auth/signup', {
    data: { role: 'traveller', travellerType: 'normal', username, email: `${username}@example.test`, password: PASSWORD, fullName: `Smoke ${username}` },
  });
  expect(res.status(), await res.text()).toBe(201);
  return { username, context };
}

test('message someone from their profile; they see it unread and reply', async ({ browser }) => {
  const alice = await account(browser);
  const bob = await account(browser);
  const page = await alice.context.newPage();
  const errors = trackPageErrors(page);

  await page.goto(`/u/${bob.username}`);
  await page.getByRole('link', { name: 'Message' }).click();
  // Phones show just the conversation; wide screens show the inbox beside it.
  await expect(page.getByText('No messages yet. Say hello.')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/backpacker_sam|wanderlust_jenny|nomad_alex/)).toHaveCount(0);

  const hello = `Hi from the smoke test ${Date.now()}`;
  await page.getByLabel('Message', { exact: true }).fill(hello);
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByRole('region', { name: 'Conversation' }).getByText(hello, { exact: true })).toBeVisible();

  // Bob sees the conversation, unread, then opens it and replies.
  const bobPage = await bob.context.newPage();
  await bobPage.goto('/?tab=messages');
  const row = bobPage.getByRole('button', { name: new RegExp(`Smoke ${alice.username}`) });
  await expect(row).toBeVisible({ timeout: 60_000 });
  await expect(row.getByLabel('1 unread')).toBeVisible();
  await row.click();
  await expect(bobPage.getByRole('region', { name: 'Conversation' }).getByText(hello, { exact: true })).toBeVisible();
  const reply = `Hello back ${Date.now()}`;
  await bobPage.getByLabel('Message', { exact: true }).fill(reply);
  await bobPage.getByRole('button', { name: 'Send' }).click();
  await expect(bobPage.getByRole('region', { name: 'Conversation' }).getByText(reply, { exact: true })).toBeVisible();

  // Alice's open thread picks up the reply by itself (checked every few seconds).
  await expect(page.getByRole('region', { name: 'Conversation' }).getByText(reply, { exact: true })).toBeVisible({ timeout: 20_000 });
  expect(errors).toEqual([]);
  await Promise.all([alice.context.close(), bob.context.close()]);
});

test('a username that does not exist cannot be messaged', async ({ browser }) => {
  const me = await account(browser);
  const page = await me.context.newPage();
  await page.goto('/?tab=messages');
  await expect(page.getByRole('heading', { name: 'Messages' })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('No messages yet')).toBeVisible();
  await page.getByLabel('Message someone by username').fill('smoke_nobody_zz9');
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByText('No account with that username.')).toBeVisible();
  await me.context.close();
});
