import { describe, expect, it } from 'vitest';
import { canViewContent, initialFollowStatus, mayBePrivate } from '@/lib/server/privacy';
import { changePrivacy, changeTravellerType } from '@/lib/server/account-type';

const owner = { id: 'owner', isPrivate: true };
const none = { follows: false, blocked: false };

describe('canViewContent (SEC-12)', () => {
  it('owners always see their own content', () => {
    expect(canViewContent('owner', owner, { follows: false, blocked: true })).toBe(true);
  });

  it('private content is hidden from non-followers and logged-out viewers', () => {
    expect(canViewContent('stranger', owner, none)).toBe(false);
    expect(canViewContent(null, owner, none)).toBe(false);
  });

  it('accepted followers can see private content', () => {
    expect(canViewContent('friend', owner, { follows: true, blocked: false })).toBe(true);
  });

  it('public content is visible to everyone except blocked users', () => {
    const pub = { id: 'owner', isPrivate: false };
    expect(canViewContent(null, pub, none)).toBe(true);
    expect(canViewContent('x', pub, { follows: false, blocked: true })).toBe(false);
  });

  it('a block wins over an accepted follow', () => {
    expect(canViewContent('friend', owner, { follows: true, blocked: true })).toBe(false);
  });
});

describe('account model', () => {
  it('only normal travellers may be private', () => {
    expect(mayBePrivate('traveller', 'normal')).toBe(true);
    expect(mayBePrivate('traveller', 'vlogger')).toBe(false);
    expect(mayBePrivate('business', null)).toBe(false);
  });

  it('follows on private accounts start as requests', () => {
    expect(initialFollowStatus({ isPrivate: true })).toBe('pending');
    expect(initialFollowStatus({ isPrivate: false })).toBe('accepted');
  });

  it('switching to vlogger forces public and auto-approves pending requests', () => {
    const r = changeTravellerType({ role: 'traveller', travellerType: 'normal', isPrivate: true }, 'vlogger');
    expect(r).toEqual({ ok: true, next: { role: 'traveller', travellerType: 'vlogger', isPrivate: false }, approvePendingFollows: true });
  });

  it('switching back to normal requires an explicit public/private choice', () => {
    const vlogger = { role: 'traveller' as const, travellerType: 'vlogger' as const, isPrivate: false };
    expect(changeTravellerType(vlogger, 'normal').ok).toBe(false);
    const r = changeTravellerType(vlogger, 'normal', { isPrivate: true });
    expect(r.ok && r.next).toEqual({ role: 'traveller', travellerType: 'normal', isPrivate: true });
  });

  it('businesses cannot change traveller type or go private', () => {
    const biz = { role: 'business' as const, travellerType: null, isPrivate: false };
    expect(changeTravellerType(biz, 'vlogger').ok).toBe(false);
    expect(changePrivacy(biz, true).ok).toBe(false);
  });

  it('vloggers cannot go private', () => {
    expect(changePrivacy({ role: 'traveller', travellerType: 'vlogger', isPrivate: false }, true).ok).toBe(false);
  });

  it('going public auto-approves pending requests; going private does not', () => {
    const priv = { role: 'traveller' as const, travellerType: 'normal' as const, isPrivate: true };
    const toPublic = changePrivacy(priv, false);
    expect(toPublic.ok && toPublic.approvePendingFollows).toBe(true);
    const toPrivate = changePrivacy({ ...priv, isPrivate: false }, true);
    expect(toPrivate.ok && toPrivate.approvePendingFollows).toBe(false);
  });
});
