import { describe, expect, it } from 'vitest';
import { ACCOUNT_KINDS, EMPTY_DRAFT, accountKindOf, signupPayload, stepErrors, stepsFor, type SignupDraft } from '@/lib/account-types';
import { signupSchema } from '@/lib/validations';

const traveller: SignupDraft = {
  ...EMPTY_DRAFT,
  role: 'traveller',
  kind: 'normal',
  fullName: 'Asha Rao',
  username: 'Asha.Travels',
  email: 'asha@example.com',
  password: 'Str0ng!pass',
  isPrivate: true,
  acceptTerms: true,
};

const business: SignupDraft = {
  ...EMPTY_DRAFT,
  role: 'business',
  kind: 'restaurant',
  fullName: 'Ravi Shetty',
  username: 'coastal_kitchen',
  email: 'hello@coastal.example',
  password: 'Str0ng!pass',
  acceptTerms: true,
  businessName: 'Coastal Kitchen',
  registrationNumber: 'FSSAI-1234',
  gstNumber: '29abcde1234f1z5',
  businessPhone: '+91 98450 00000',
  address: 'Beach Road, Malpe, Udupi',
  latitude: 13.35,
  longitude: 74.7,
};

describe('account model', () => {
  it('only personal travellers can be private', () => {
    expect(Object.entries(ACCOUNT_KINDS).filter(([, k]) => k.canBePrivate).map(([kind]) => kind)).toEqual(['normal']);
  });

  it('derives the kind from a user', () => {
    expect(accountKindOf({ role: 'traveller', travellerType: 'vlogger' })).toBe('vlogger');
    expect(accountKindOf({ role: 'business', businessProfile: { businessType: 'hotel' } })).toBe('hotel');
  });

  it('business signup has location and business steps; travellers skip them', () => {
    expect(stepsFor('traveller')).toEqual(['role', 'kind', 'profile']);
    expect(stepsFor('business')).toEqual(['role', 'kind', 'business', 'location', 'profile']);
  });
});

describe('signup step validation', () => {
  it('blocks each step until required choices are made', () => {
    expect(stepErrors('role', EMPTY_DRAFT).role).toBeDefined();
    expect(stepErrors('kind', { ...EMPTY_DRAFT, role: 'traveller' }).kind).toBeDefined();
  });

  it('accepts a complete traveller profile', () => {
    expect(stepErrors('profile', traveller)).toEqual({});
  });

  it('flags a weak password, bad username and missing terms', () => {
    const e = stepErrors('profile', { ...traveller, password: 'weak', username: 'a b', acceptTerms: false });
    expect(Object.keys(e).sort()).toEqual(['acceptTerms', 'password', 'username']);
  });

  it('requires a map pin and address for businesses', () => {
    const e = stepErrors('location', { ...business, latitude: null, address: '' });
    expect(e.latitude).toBeDefined();
    expect(e.address).toBeDefined();
  });

  it('rejects an invalid GSTIN but allows leaving it empty', () => {
    expect(stepErrors('business', { ...business, gstNumber: 'NOTAGST' }).gstNumber).toBeDefined();
    expect(stepErrors('business', { ...business, gstNumber: '' })).toEqual({});
  });
});

describe('signup payload matches the server schema', () => {
  it('traveller payload is accepted, normalised and keeps privacy', () => {
    const parsed = signupSchema.parse(signupPayload(traveller));
    expect(parsed.username).toBe('asha.travels');
    expect(parsed.isPrivate).toBe(true);
  });

  it('creators are never sent as private', () => {
    const payload = signupPayload({ ...traveller, kind: 'vlogger', isPrivate: true });
    expect('isPrivate' in payload && payload.isPrivate).toBe(false);
  });

  it('business payload is accepted with location and uppercased GSTIN', () => {
    const parsed = signupSchema.parse(signupPayload(business));
    expect(parsed.businessProfile?.businessType).toBe('restaurant');
    expect(parsed.businessProfile?.gstNumber).toBe('29ABCDE1234F1Z5');
    expect(parsed.businessProfile?.latitude).toBe(13.35);
  });

  it('server rejects a business without a map pin, even if the UI is bypassed', () => {
    const payload = signupPayload({ ...business, latitude: null, longitude: null });
    expect(signupSchema.safeParse(payload).success).toBe(false);
  });
});
