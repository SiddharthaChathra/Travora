import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { insertPost, makeAdmin, resetRateLimits } from './db';
import { PASSWORD, newUsername, trackPageErrors } from './helpers';

// Every setting is checked twice: changed through its real page, then proven on the server
// (feed, comments, messages, notifications, stories) from another account's point of view.
test.beforeEach(resetRateLimits);

type Acct = { username: string; context: BrowserContext };

async function account(browser: Browser, travellerType: 'normal' | 'vlogger' = 'normal'): Promise<Acct> {
  const username = newUsername();
  const context = await browser.newContext();
  const res = await context.request.post('/api/auth/signup', {
    data: { role: 'traveller', travellerType, username, email: `${username}@example.test`, password: PASSWORD, fullName: `Smoke ${username}` },
  });
  expect(res.status(), await res.text()).toBe(201);
  return { username, context };
}

const api = (a: Acct) => a.context.request;
async function postId(a: Acct, caption: string) {
  await insertPost(a.username, caption);
  const r = await (await api(a).get(`/api/users/${a.username}/posts`)).json();
  return (r.posts as { id: string; caption: string }[]).find((p) => p.caption === caption)!.id;
}
async function notificationTypes(a: Acct) {
  const r = await (await api(a).get('/api/notifications')).json();
  return (r.notifications as { type: string; actor: { username: string } }[]).map((n) => `${n.type}:${n.actor.username}`);
}
async function openSettings(page: Page, slug: string) {
  await page.goto(`/settings/${slug}`);
  await expect(page.getByRole('button', { name: 'Back to settings' })).toBeVisible({ timeout: 60_000 });
}
const saved = (page: Page) => expect(page.getByRole('status').filter({ hasText: /\.$/ }).first()).toBeVisible();

test('settings list: everything is live except paid subscriptions', async ({ browser }) => {
  const me = await account(browser);
  const page = await me.context.newPage();
  await page.goto('/settings');
  await expect(page.getByText('Muted Accounts')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('Soon', { exact: true })).toHaveCount(1);
  await expect(page.getByText('Content Preferences')).toHaveCount(0);
  await page.goto('/settings/subscriptions');
  await expect(page.getByText('Coming soon')).toBeVisible({ timeout: 60_000 });
  await me.context.close();
});

test('notifications: a switched-off type is not created; others still are', async ({ browser }, info) => {
  test.skip(info.project.name.includes('mobile'), 'server rule; the page itself is covered on desktop');
  const a = await account(browser);
  const b = await account(browser);
  const id = await postId(a, `Notify me ${Date.now()}`);
  const page = await a.context.newPage();
  const errors = trackPageErrors(page);
  await openSettings(page, 'notifications');
  await page.getByRole('switch', { name: 'Likes' }).uncheck();
  await saved(page);

  await api(b).post(`/api/posts/${id}/like`);
  await api(b).post(`/api/posts/${id}/comments`, { data: { text: 'Lovely place' } });
  const types = await notificationTypes(a);
  expect(types).toContain(`comment:${b.username}`);
  expect(types).not.toContain(`like:${b.username}`);
  expect(errors).toEqual([]);
  await Promise.all([a.context.close(), b.context.close()]);
});

test('mute from a profile hides their posts from my feed; unmute from Settings brings them back', async ({ browser }) => {
  const a = await account(browser);
  const b = await account(browser);
  const caption = `Muted post ${Date.now()}`;
  await insertPost(b.username, caption);
  const inFeed = async () => JSON.stringify(await (await api(a).get('/api/feed?limit=50')).json()).includes(caption);
  expect(await inFeed()).toBe(true);

  const page = await a.context.newPage();
  await page.goto(`/u/${b.username}`);
  await page.getByRole('button', { name: 'More' }).click({ timeout: 60_000 });
  await page.getByRole('button', { name: 'Mute posts' }).click();
  await expect(page.getByText('Their posts won’t appear in your feed.')).toBeVisible();
  expect(await inFeed()).toBe(false);

  await openSettings(page, 'muted');
  const row = page.getByRole('listitem').filter({ hasText: `@${b.username}` });
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: 'Unmute' }).click();
  await expect(page.getByText(`Removed @${b.username}.`)).toBeVisible();
  expect(await inFeed()).toBe(true);
  await Promise.all([a.context.close(), b.context.close()]);
});

test('comments: restricted, hidden words and "who can comment" are enforced', async ({ browser }, info) => {
  test.skip(info.project.name.includes('mobile'), 'server rules; pages covered on desktop');
  const owner = await account(browser);
  const restricted = await account(browser);
  const other = await account(browser);
  const id = await postId(owner, `Comment rules ${Date.now()}`);
  const page = await owner.context.newPage();

  await openSettings(page, 'restricted');
  await page.getByLabel('Restrict someone').fill(restricted.username);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText(`Added @${restricted.username}.`)).toBeVisible();

  await openSettings(page, 'hidden-words');
  await page.getByLabel('Your words and phrases').fill('spoiler');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Remove spoiler' })).toBeVisible();

  await api(restricted).post(`/api/posts/${id}/comments`, { data: { text: 'From a restricted account' } });
  await api(other).post(`/api/posts/${id}/comments`, { data: { text: 'Huge SPOILER ahead' } });
  await api(other).post(`/api/posts/${id}/comments`, { data: { text: 'A normal comment' } });
  const seen = async (a: Acct) => ((await (await api(a).get(`/api/posts/${id}/comments`)).json()).comments as { text: string }[]).map((c) => c.text);
  expect(await seen(other)).toEqual(['Huge SPOILER ahead', 'A normal comment']); // own held comment + normal
  expect(await seen(owner)).toEqual(['From a restricted account', 'A normal comment']);
  expect(await seen(restricted)).toEqual(['From a restricted account', 'A normal comment']);
  expect(await notificationTypes(owner)).not.toContain(`comment:${restricted.username}`);

  await openSettings(page, 'comments');
  await page.getByLabel('No one (comments off)').check();
  await saved(page);
  const blocked = await api(other).post(`/api/posts/${id}/comments`, { data: { text: 'Can I?' } });
  expect(blocked.status()).toBe(403);
  await Promise.all([owner.context.close(), restricted.context.close(), other.context.close()]);
});

test('messages: "only people you follow" stops strangers, but they can reply once you write', async ({ browser }, info) => {
  test.skip(info.project.name.includes('mobile'), 'server rule; page covered on desktop');
  const a = await account(browser);
  const stranger = await account(browser);
  const page = await a.context.newPage();
  await openSettings(page, 'messages');
  await page.getByLabel('Only people you follow').check();
  await saved(page);

  const first = await api(stranger).post('/api/messages', { data: { receiverUsername: a.username, text: 'Hi there' } });
  expect(first.status()).toBe(403);
  expect((await first.json()).message).toContain('only gets messages from people they follow');

  expect((await api(a).post('/api/messages', { data: { receiverUsername: stranger.username, text: 'Hello!' } })).status()).toBe(201);
  expect((await api(stranger).post('/api/messages', { data: { receiverUsername: a.username, text: 'Thanks for writing' } })).status()).toBe(201);
  await Promise.all([a.context.close(), stranger.context.close()]);
});

test('mentions notify, unless "who can mention you" says no one', async ({ browser }, info) => {
  test.skip(info.project.name.includes('mobile'), 'server rule; page covered on desktop');
  const a = await account(browser);
  const b = await account(browser);
  const id = await postId(b, `Mention test ${Date.now()}`);
  await api(b).post(`/api/posts/${id}/comments`, { data: { text: `Come along @${a.username}!` } });
  expect(await notificationTypes(a)).toContain(`mention:${b.username}`);

  const page = await a.context.newPage();
  await openSettings(page, 'tags-mentions');
  await page.getByLabel('No one').check();
  await saved(page);
  const id2 = await postId(b, `Mention test 2 ${Date.now()}`);
  await api(b).post(`/api/posts/${id2}/comments`, { data: { text: `Again @${a.username}` } });
  expect((await notificationTypes(a)).filter((t) => t === `mention:${b.username}`)).toHaveLength(1);
  await Promise.all([a.context.close(), b.context.close()]);
});

test('like counts: hidden from others on my posts, still shown to me', async ({ browser }, info) => {
  test.skip(info.project.name.includes('mobile'), 'server rule; page covered on desktop');
  const a = await account(browser);
  const b = await account(browser);
  const id = await postId(a, `Counts ${Date.now()}`);
  const page = await a.context.newPage();
  await openSettings(page, 'like-share-counts');
  await page.getByRole('switch', { name: 'Hide like counts on your posts' }).check();
  await saved(page);

  const liked = await (await api(b).post(`/api/posts/${id}/like`)).json();
  expect(liked.likes).toBeNull();
  const forB = (await (await api(b).get(`/api/users/${a.username}/posts`)).json()).posts[0];
  const forA = (await (await api(a).get(`/api/users/${a.username}/posts`)).json()).posts[0];
  expect(forB.likes).toBeNull();
  expect(forA.likes).toBe(1);
  await Promise.all([a.context.close(), b.context.close()]);
});

test('stories: post one for close friends from the app; only close friends see it; archive and download', async ({ browser }) => {
  const a = await account(browser);
  const friend = await account(browser);
  const follower = await account(browser);
  await api(friend).post(`/api/follows/${a.username}`);
  await api(follower).post(`/api/follows/${a.username}`);

  const page = await a.context.newPage();
  const errors = trackPageErrors(page);
  await openSettings(page, 'close-friends');
  await page.getByLabel('Add a close friend').fill(friend.username);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText(`Added @${friend.username}.`)).toBeVisible();

  await page.goto('/');
  await page.getByRole('button', { name: 'Add to your story' }).click({ timeout: 60_000 });
  await page.getByLabel('Photo or video').setInputFiles('public/brand/icon-512.png');
  await page.getByLabel('Caption (optional)').fill('Close friends only test');
  await page.getByLabel('Close friends only').check();
  await page.getByRole('button', { name: 'Share story' }).click();
  await expect(page.getByText('Story shared')).toBeVisible({ timeout: 60_000 });

  const sees = async (x: Acct) => JSON.stringify(await (await api(x).get('/api/stories')).json()).includes('Close friends only test');
  expect(await sees(friend)).toBe(true);
  expect(await sees(follower)).toBe(false);

  // Hide story from the friend: they stop seeing it too.
  await openSettings(page, 'story-location');
  await page.getByLabel('Hide your stories from').fill(friend.username);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText(`Added @${friend.username}.`)).toBeVisible();
  expect(await sees(friend)).toBe(false);

  await openSettings(page, 'archiving');
  await expect(page.getByRole('list', { name: 'Story archive' }).getByText(/close friends/)).toBeVisible();
  const download = await api(a).get('/api/user/export');
  expect(download.headers()['content-disposition']).toContain('attachment');
  const data = await download.json();
  expect(data.account.username).toBe(a.username);
  expect(JSON.stringify(data)).not.toContain('password_hash');
  expect(data.stories).toHaveLength(1);
  expect(errors).toEqual([]);
  await Promise.all([a.context.close(), friend.context.close(), follower.context.close()]);
});

test('accessibility, language, status and permissions pages save and show real values', async ({ browser }) => {
  const a = await account(browser);
  const page = await a.context.newPage();
  const errors = trackPageErrors(page);

  await openSettings(page, 'accessibility');
  await page.getByLabel('Larger').check();
  await saved(page);
  await expect(page.locator('html')).toHaveAttribute('data-text-size', 'larger');
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-text-size', 'larger', { timeout: 60_000 });

  await openSettings(page, 'language');
  await page.getByLabel('Hindi (हिन्दी)').check();
  await expect(page.getByText('Trip plans will be written in Hindi.')).toBeVisible();
  expect((await (await api(a).get('/api/user/settings')).json()).prefs.planLanguage).toBe('hi');

  await openSettings(page, 'status');
  await expect(page.getByText('Your account is in good standing')).toBeVisible();

  await openSettings(page, 'website-permissions');
  await expect(page.getByRole('list', { name: 'Permissions' }).getByText('Location', { exact: true })).toBeVisible();
  await expect(page.getByText('…')).toHaveCount(0);
  expect(errors).toEqual([]);
  await a.context.close();
});

test('creator verification: apply in Settings, staff approve, badge granted', async ({ browser }, info) => {
  test.skip(info.project.name.includes('mobile'), 'one full review round is enough');
  const creator = await account(browser, 'vlogger');
  const staff = await account(browser);
  await makeAdmin(staff.username);

  const page = await creator.context.newPage();
  await openSettings(page, 'verified');
  await page.getByLabel('Links to your work').fill('https://www.youtube.com/@travora-smoke-test');
  await page.getByLabel('About you').fill('I film slow travel in the Himalayas and post a new trip every week.');
  await page.getByRole('button', { name: 'Apply for verification' }).click();
  await expect(page.getByText('Waiting for review')).toBeVisible();

  const review = await staff.context.newPage();
  await review.goto('/admin/creators');
  const card = review.getByRole('article').filter({ hasText: `@${creator.username}` });
  await expect(card).toBeVisible({ timeout: 60_000 });
  await card.getByRole('button', { name: 'Approve' }).click();
  await expect(card.getByText('Approved. The creator has been notified.')).toBeVisible();

  await openSettings(page, 'verified');
  await expect(page.getByText('Your account is verified')).toBeVisible();
  expect(await notificationTypes(creator)).toContain('creator_verified:travora');
  await Promise.all([creator.context.close(), staff.context.close()]);
});

test('feed comments load from the server (posts with comments no longer show 0)', async ({ browser }) => {
  const a = await account(browser);
  const b = await account(browser);
  await api(a).post(`/api/follows/${b.username}`);
  const caption = `Has comments ${Date.now()}`;
  const id = await postId(b, caption);
  await api(b).post(`/api/posts/${id}/comments`, { data: { text: 'First comment from the author' } });

  const page = await a.context.newPage();
  await page.goto('/');
  const post = page.locator('article, .post-card').filter({ hasText: caption }).first();
  await expect(post).toBeVisible({ timeout: 60_000 });
  await post.getByText('View all 1 comments').click();
  await expect(post.getByText('First comment from the author')).toBeVisible();
  await Promise.all([a.context.close(), b.context.close()]);
});
