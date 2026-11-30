import { describe, expect, it } from 'vitest';
import { createPostSchema, feedQuerySchema, gstSchema, loginSchema, passwordSchema, signupSchema, usernameSchema } from '@/lib/validations';

const validTraveller = {
  role: 'traveller',
  username: 'Asha.Travels',
  email: ' Asha@Example.com ',
  password: 'Str0ng!pass',
  fullName: 'Asha',
};

describe('signup validation', () => {
  it('normalises username and email to lowercase', () => {
    const r = signupSchema.parse(validTraveller);
    expect(r.username).toBe('asha.travels');
    expect(r.email).toBe('asha@example.com');
  });

  it('requires business details for business accounts', () => {
    expect(signupSchema.safeParse({ ...validTraveller, role: 'business' }).success).toBe(false);
  });

  it('accepts restaurants with GST and map location', () => {
    const r = signupSchema.safeParse({
      ...validTraveller,
      role: 'business',
      businessProfile: {
        businessType: 'restaurant',
        businessName: 'Coastal Kitchen',
        registrationNumber: 'FSSAI-1234',
        gstNumber: '29abcde1234f1zw',
        phone: '+91 98450 00000',
        address: 'Beach Road, Udupi, Karnataka',
        latitude: 13.34,
        longitude: 74.74,
      },
    });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.businessProfile?.gstNumber).toBe('29ABCDE1234F1ZW');
  });
});

describe('field rules', () => {
  it('blocks usernames that could inject PostgREST filters (SEC-06)', () => {
    for (const bad of ['a,b', 'x.eq.y)', 'name)', 'has space', 'ab', 'a'.repeat(31)]) {
      expect(usernameSchema.safeParse(bad).success, bad).toBe(false);
    }
  });

  it('enforces the password checklist (SEC-16)', () => {
    expect(passwordSchema.safeParse('short1!').success).toBe(false);
    expect(passwordSchema.safeParse('alllowercase1!').success).toBe(false);
    expect(passwordSchema.safeParse('NoNumbers!!').success).toBe(false);
    expect(passwordSchema.safeParse('NoSymbols123').success).toBe(false);
    expect(passwordSchema.safeParse('Str0ng!pass').success).toBe(true);
  });

  it('validates GSTIN format', () => {
    expect(gstSchema.safeParse('29ABCDE1234F1ZW').success).toBe(true);
    expect(gstSchema.safeParse('INVALIDGST').success).toBe(false);
  });

  it('lowercases login identifiers', () => {
    expect(loginSchema.parse({ identifier: ' Asha@Example.com', password: 'x' }).identifier).toBe('asha@example.com');
  });

  it('caps the feed page size (SEC-19)', () => {
    expect(feedQuerySchema.safeParse({ limit: '1000' }).success).toBe(false);
    expect(feedQuerySchema.parse({}).limit).toBe(20);
  });

  it('requires media on posts', () => {
    expect(createPostSchema.safeParse({ caption: 'hi', media: [] }).success).toBe(false);
  });
});
