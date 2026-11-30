import { describe, expect, it } from 'vitest';
import { DEFAULT_PREFS, containsHiddenWord, extractMentions, prefsPatchSchema, readPrefs } from '@/lib/settings-prefs';

describe('readPrefs', () => {
  it('fills every default for a missing row', () => {
    expect(readPrefs(null)).toEqual(DEFAULT_PREFS);
    expect(DEFAULT_PREFS.notify.likes).toBe(true);
    expect(DEFAULT_PREFS.commentsFrom).toBe('everyone');
    expect(DEFAULT_PREFS.planLanguage).toBe('en');
  });

  it('keeps valid keys and defaults broken ones instead of failing', () => {
    const p = readPrefs({ commentsFrom: 'followers', messagesFrom: 'aliens', hideLikeCounts: true, junk: 1 });
    expect(p.commentsFrom).toBe('followers');
    expect(p.messagesFrom).toBe('everyone');
    expect(p.hideLikeCounts).toBe(true);
    expect(p).not.toHaveProperty('junk');
  });
});

describe('prefsPatchSchema', () => {
  it('keeps only the keys sent, so saving one setting never resets the others', () => {
    expect(prefsPatchSchema.parse({ storyReplies: 'off' })).toEqual({ storyReplies: 'off' });
    expect(Object.keys(prefsPatchSchema.parse({ hideLikeCounts: true }))).toEqual(['hideLikeCounts']);
  });

  it('rejects unknown keys and bad values', () => {
    expect(prefsPatchSchema.safeParse({ isAdmin: true }).success).toBe(false);
    expect(prefsPatchSchema.safeParse({ commentsFrom: 'friends' }).success).toBe(false);
    expect(prefsPatchSchema.safeParse({ commentsFrom: 'off' }).success).toBe(true);
  });

  it('normalises hidden words and limits their length', () => {
    const ok = prefsPatchSchema.parse({ hiddenWords: { builtIn: false, custom: ['  Spoiler  '] } });
    expect(ok.hiddenWords?.custom).toEqual(['spoiler']);
    expect(prefsPatchSchema.safeParse({ hiddenWords: { builtIn: false, custom: ['x'.repeat(41)] } }).success).toBe(false);
  });
});

describe('containsHiddenWord', () => {
  it('matches whole words, any case', () => {
    expect(containsHiddenWord('What a SCAM this was', ['scam'])).toBe(true);
    expect(containsHiddenWord('scampi was great', ['scam'])).toBe(false);
  });

  it('matches phrases as substrings and ignores empty entries', () => {
    expect(containsHiddenWord('book now at cheap rates!!', ['cheap rates'])).toBe(true);
    expect(containsHiddenWord('anything', ['', '  '])).toBe(false);
  });

  it('treats regex characters literally', () => {
    expect(containsHiddenWord('price is $5.00', ['$5.00'])).toBe(true);
    expect(containsHiddenWord('price is $5x00', ['$5.00'])).toBe(false); // "." isn't a wildcard
    expect(containsHiddenWord('a+b', ['a.b'])).toBe(false);
  });
});

describe('extractMentions', () => {
  it('finds @usernames, lowercased and unique', () => {
    expect(extractMentions('Thanks @Alice_1 and @bob.travels! cc @alice_1')).toEqual(['alice_1', 'bob.travels']);
  });

  it('ignores emails and too-short names', () => {
    expect(extractMentions('mail me at sam@example.com or @ab')).toEqual([]);
  });

  it('caps at 10', () => {
    const text = Array.from({ length: 15 }, (_, i) => `@user${i}x`).join(' ');
    expect(extractMentions(text)).toHaveLength(10);
  });
});
