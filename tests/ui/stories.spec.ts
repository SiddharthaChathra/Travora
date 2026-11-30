import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { resetRateLimits } from './db';
import { PASSWORD, newUsername, trackPageErrors } from './helpers';

// Stories end to end: post from the app, view (seen by), react, reply, share in a message,
// highlights on the profile, and the owner's settings for replies and sharing.
test.beforeEach(resetRateLimits);

type Acct = { username: string; context: BrowserContext };

async function account(browser: Browser): Promise<Acct> {
  const username = newUsername();
  const context = await browser.newContext();
  const res = await context.request.post('/api/auth/signup', {
    data: { role: 'traveller', travellerType: 'normal', username, email: `${username}@example.test`, password: PASSWORD, fullName: `Smoke ${username}` },
  });
  expect(res.status(), await res.text()).toBe(201);
  return { username, context };
}

async function postStory(page: Page, caption: string) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Add to your story' }).click({ timeout: 60_000 });
  await page.getByLabel('Photo or video').setInputFiles('public/brand/icon-512.png');
  await page.getByLabel('Caption (optional)').fill(caption);
  await page.getByRole('button', { name: 'Share story' }).click();
  await expect(page.getByText('Story shared')).toBeVisible({ timeout: 60_000 });
}

async function openStoryOf(page: Page, username: string) {
  await page.goto('/');
  // The dev-only Next.js badge sits over the bottom of the story on phones; it isn't part of the app.
  await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' });
  await page.locator('.story-wrapper').filter({ hasText: username }).first().click({ timeout: 60_000 });
  await expect(page.locator('.story-viewer-overlay')).toBeVisible();
}

const thread = async (a: Acct, other: string) =>
  ((await (await a.context.request.get(`/api/messages?with=${other}`)).json()).messages as { kind: string; text: string; story: { available: boolean } | null }[]);

test('react, reply and "seen by" on a story', async ({ browser }) => {
  const owner = await account(browser);
  const fan = await account(browser);
  await fan.context.request.post(`/api/follows/${owner.username}`);

  const ownerPage = await owner.context.newPage();
  const errors = trackPageErrors(ownerPage);
  await postStory(ownerPage, 'Sunset at the fort');

  const fanPage = await fan.context.newPage();
  await openStoryOf(fanPage, owner.username);
  await expect(fanPage.getByText('Sunset at the fort')).toBeVisible();
  // Focusing the reply box pauses the story, so it stays open while typing.
  await fanPage.getByLabel('Reply to story').fill('Looks amazing!');
  await fanPage.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(fanPage.getByText(`Reply sent to @${owner.username}`)).toBeVisible();
  await fanPage.getByRole('button', { name: 'React 🔥' }).click();
  await expect(fanPage.getByText(`Sent 🔥 to @${owner.username}`)).toBeVisible();

  const msgs = await thread(owner, fan.username);
  expect(msgs.map((m) => `${m.kind}:${m.text}`)).toEqual(['story_reply:Looks amazing!', 'story_reaction:🔥']);
  expect(msgs.every((m) => m.story?.available)).toBe(true);

  // The owner sees who viewed it, and the reply shows with the story in Messages.
  await openStoryOf(ownerPage, owner.username);
  await ownerPage.getByRole('button', { name: /Seen by 1/ }).click();
  await expect(ownerPage.getByRole('region', { name: 'Story viewers' }).getByText(`@${fan.username}`)).toBeVisible();

  await ownerPage.goto(`/?tab=messages&to=${fan.username}`);
  const convo = ownerPage.getByRole('region', { name: 'Conversation' });
  await expect(convo.getByText('Replied to your story')).toBeVisible({ timeout: 60_000 });
  await expect(convo.getByRole('img', { name: 'Story' }).first()).toBeVisible();
  expect(errors).toEqual([]);
  await Promise.all([owner.context.close(), fan.context.close()]);
});

test('share a story in a message; the owner can turn sharing and replies off', async ({ browser }, info) => {
  test.skip(info.project.name.includes('mobile'), 'server rules; the viewer is covered above on both');
  const owner = await account(browser);
  const fan = await account(browser);
  const friend = await account(browser);
  await fan.context.request.post(`/api/follows/${owner.username}`);

  const ownerPage = await owner.context.newPage();
  await postStory(ownerPage, 'Share me');

  const fanPage = await fan.context.newPage();
  await openStoryOf(fanPage, owner.username);
  await fanPage.getByRole('button', { name: 'Share', exact: true }).click();
  await fanPage.getByLabel('Send to username').fill(friend.username);
  await fanPage.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(fanPage.getByText(`Story sent to @${friend.username}`)).toBeVisible();
  const got = await thread(friend, fan.username);
  expect(got[0].kind).toBe('story_share');
  expect(got[0].story?.available).toBe(true); // public account: the friend may see it

  await ownerPage.goto('/settings/story-location');
  await ownerPage.getByRole('switch', { name: 'Allow sharing in messages' }).uncheck();
  await expect(ownerPage.getByText('Your stories can’t be shared.')).toBeVisible();
  await ownerPage.getByLabel('No one').check();
  await expect(ownerPage.getByText('Story replies: no one.')).toBeVisible();
  const prefs = (await (await owner.context.request.get('/api/user/settings')).json()).prefs;
  expect({ shares: prefs.allowStoryShares, replies: prefs.storyReplies }).toEqual({ shares: false, replies: 'off' });

  const stories = (await (await fan.context.request.get('/api/stories')).json()).stories as { items: { id: string }[] }[];
  const storyId = stories[0].items[0].id;
  expect((await fan.context.request.post(`/api/stories/${storyId}/share`, { data: { receiverUsername: friend.username } })).status()).toBe(403);
  expect((await fan.context.request.post(`/api/stories/${storyId}/reply`, { data: { text: 'hi' } })).status()).toBe(403);
  await Promise.all([owner.context.close(), fan.context.close(), friend.context.close()]);
});

test('highlights: add a story from the viewer, it shows on the profile for others', async ({ browser }) => {
  const owner = await account(browser);
  const visitor = await account(browser);
  const page = await owner.context.newPage();
  const errors = trackPageErrors(page);
  await postStory(page, 'Beach day');

  await openStoryOf(page, owner.username);
  await page.getByRole('button', { name: 'Add to highlight' }).click();
  await page.getByLabel('New highlight name').fill('Goa 2026');
  await page.getByRole('region', { name: 'Add to highlight' }).getByRole('button', { name: 'Create' }).click();
  await expect(page.getByText('Added to your highlight')).toBeVisible();

  const visit = await visitor.context.newPage();
  await visit.goto(`/u/${owner.username}`);
  const row = visit.getByRole('list', { name: 'Highlights' });
  await row.getByRole('button', { name: 'Goa 2026' }).click({ timeout: 60_000 });
  await expect(visit.getByRole('dialog').getByText('Beach day')).toBeVisible();
  await expect(visit.getByRole('button', { name: 'Delete highlight' })).toHaveCount(0);
  expect(errors).toEqual([]);
  await Promise.all([owner.context.close(), visitor.context.close()]);
});
