/**
 * The account model, shared by signup, badges and settings.
 *
 * TRAVELLER
 *   personal  (traveller_type 'normal')  — private or public
 *   creator   (traveller_type 'vlogger') — always public
 * BUSINESS (always public)
 *   agency | hotel | restaurant
 */

import { GSTIN_MESSAGES, gstinProblem } from './gstin';

export type Role = 'traveller' | 'business';
export type TravellerKind = 'normal' | 'vlogger';
export type BusinessKind = 'agency' | 'hotel' | 'restaurant';
export type AccountKind = TravellerKind | BusinessKind;

export interface KindInfo {
  label: string;
  /** Short badge text on profiles. */
  badge: string;
  description: string;
  /** Whether this kind of account can be private. */
  canBePrivate: boolean;
}

export const ACCOUNT_KINDS: Record<AccountKind, KindInfo> = {
  normal: {
    label: 'Personal',
    badge: 'Traveller',
    description: 'Share trips with friends and family. Choose public or private.',
    canBePrivate: true,
  },
  vlogger: {
    label: 'Creator',
    badge: 'Creator',
    description: 'Post vlogs and reels, build a channel and a community. Always public so people can discover you.',
    canBePrivate: false,
  },
  agency: {
    label: 'Travel agency',
    badge: 'Agency',
    description: 'Tours, packages and trip planning for travellers.',
    canBePrivate: false,
  },
  hotel: {
    label: 'Hotel or stay',
    badge: 'Stay',
    description: 'Hotels, resorts, homestays and hostels.',
    canBePrivate: false,
  },
  restaurant: {
    label: 'Restaurant or café',
    badge: 'Food',
    description: 'Restaurants, cafés and food experiences.',
    canBePrivate: false,
  },
};

export function accountKindOf(user: { role: Role; travellerType?: TravellerKind | null; businessProfile?: { businessType: BusinessKind } | null }): AccountKind {
  if (user.role === 'business') return user.businessProfile?.businessType ?? 'agency';
  return user.travellerType ?? 'normal';
}

// ---------------------------------------------------------------------------
// Signup wizard
// ---------------------------------------------------------------------------

export type SignupStep = 'role' | 'kind' | 'business' | 'location' | 'profile';

export function stepsFor(role: Role | null): SignupStep[] {
  return role === 'business' ? ['role', 'kind', 'business', 'location', 'profile'] : ['role', 'kind', 'profile'];
}

export interface SignupDraft {
  role: Role | null;
  kind: AccountKind | null;
  // Profile (everyone)
  fullName: string;
  username: string;
  email: string;
  phone: string;
  password: string;
  isPrivate: boolean;
  acceptTerms: boolean;
  /** Optional demographics (travellers): "" means prefer not to say. */
  birthYear: string;
  gender: string;
  // Business
  businessName: string;
  registrationNumber: string;
  gstNumber: string;
  businessPhone: string;
  websiteUrl: string;
  bookingModel: 'direct' | 'redirect';
  address: string;
  latitude: number | null;
  longitude: number | null;
}

export const EMPTY_DRAFT: SignupDraft = {
  role: null,
  kind: null,
  fullName: '',
  username: '',
  email: '',
  phone: '',
  password: '',
  isPrivate: false,
  acceptTerms: false,
  birthYear: '',
  gender: '',
  businessName: '',
  registrationNumber: '',
  gstNumber: '',
  businessPhone: '',
  websiteUrl: '',
  bookingModel: 'redirect',
  address: '',
  latitude: null,
  longitude: null,
};

export const passwordChecks = (pw: string) => ({
  length: pw.length >= 8,
  upper: /[A-Z]/.test(pw),
  lower: /[a-z]/.test(pw),
  number: /[0-9]/.test(pw),
  symbol: /[^A-Za-z0-9]/.test(pw),
});

const USERNAME_RE = /^[a-z0-9._]{3,30}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^\+?[0-9 ()-]{6,20}$/;

/**
 * Field errors that block moving past a step. Mirrors the server schema
 * (src/lib/validations.ts) so people see problems before submitting.
 */
export function stepErrors(step: SignupStep, d: SignupDraft): Partial<Record<keyof SignupDraft, string>> {
  const e: Partial<Record<keyof SignupDraft, string>> = {};
  if (step === 'role' && !d.role) e.role = 'Choose an account type.';
  if (step === 'kind' && !d.kind) e.kind = 'Choose one to continue.';
  if (step === 'business') {
    if (!d.businessName.trim()) e.businessName = 'Enter your business name.';
    if (!d.registrationNumber.trim()) e.registrationNumber = 'Enter your registration or licence number.';
    const gstProblem = d.gstNumber.trim() ? gstinProblem(d.gstNumber) : null;
    if (gstProblem) e.gstNumber = GSTIN_MESSAGES[gstProblem];
    if (!PHONE_RE.test(d.businessPhone.trim())) e.businessPhone = 'Enter a contact number travellers can call.';
    if (d.websiteUrl.trim() && !/^https?:\/\/\S+\.\S+/i.test(d.websiteUrl.trim())) e.websiteUrl = 'Enter a full link starting with https://';
  }
  if (step === 'location') {
    if (d.address.trim().length < 5) e.address = 'Enter the full address.';
    if (d.latitude === null || d.longitude === null) e.latitude = 'Drop a pin on the map so travellers can find you.';
  }
  if (step === 'profile') {
    if (!d.fullName.trim()) e.fullName = d.role === 'business' ? 'Enter the account owner’s name.' : 'Enter your name.';
    if (!USERNAME_RE.test(d.username.trim().toLowerCase())) e.username = 'Use 3–30 characters: letters, numbers, dots or underscores.';
    if (!EMAIL_RE.test(d.email.trim())) e.email = 'Enter a valid email address.';
    if (d.phone.trim() && !PHONE_RE.test(d.phone.trim())) e.phone = 'Enter a valid phone number, or leave it empty.';
    if (!Object.values(passwordChecks(d.password)).every(Boolean)) e.password = 'Your password doesn’t meet all the rules yet.';
    if (!d.acceptTerms) e.acceptTerms = 'Please accept the terms to continue.';
  }
  return e;
}

/** The request body for POST /api/auth/signup. */
export function signupPayload(d: SignupDraft) {
  const base = {
    role: d.role,
    username: d.username.trim().toLowerCase(),
    email: d.email.trim().toLowerCase(),
    password: d.password,
    fullName: d.fullName.trim(),
    phone: d.phone.trim() || undefined,
  };
  if (d.role === 'traveller') {
    return {
      ...base,
      travellerType: d.kind,
      isPrivate: d.kind === 'normal' ? d.isPrivate : false,
      birthYear: d.birthYear ? Number(d.birthYear) : null,
      gender: d.gender || null,
    };
  }
  return {
    ...base,
    businessProfile: {
      businessType: d.kind,
      businessName: d.businessName.trim(),
      registrationNumber: d.registrationNumber.trim(),
      gstNumber: d.gstNumber.trim().toUpperCase() || undefined,
      phone: d.businessPhone.trim(),
      address: d.address.trim(),
      latitude: d.latitude ?? undefined,
      longitude: d.longitude ?? undefined,
      websiteUrl: d.websiteUrl.trim() || undefined,
      bookingModel: d.bookingModel,
    },
  };
}

/** What the registration number is called for each kind of business (India). */
export const REGISTRATION_LABEL: Record<BusinessKind, string> = {
  agency: 'Tourism or trade licence number',
  hotel: 'Hotel registration or trade licence number',
  restaurant: 'FSSAI licence number',
};

/** Saved business details, as returned in the client user. */
export interface BusinessDetails {
  businessType: BusinessKind;
  businessName: string;
  registrationNumber: string;
  gstNumber?: string | null;
  phone: string;
  address: string;
  latitude?: number | null;
  longitude?: number | null;
  websiteUrl?: string | null;
  bookingModel: 'direct' | 'redirect';
}

/** A form draft prefilled from saved business details (for editing and resubmitting). */
export function draftFromBusiness(b: BusinessDetails): SignupDraft {
  return {
    ...EMPTY_DRAFT,
    role: 'business',
    kind: b.businessType,
    businessName: b.businessName,
    registrationNumber: b.registrationNumber,
    gstNumber: b.gstNumber ?? '',
    businessPhone: b.phone,
    websiteUrl: b.websiteUrl ?? '',
    bookingModel: b.bookingModel,
    address: b.address,
    latitude: b.latitude ?? null,
    longitude: b.longitude ?? null,
  };
}

/** Errors for the business details form (the business + location steps together). */
export const businessDetailsErrors = (d: SignupDraft) => ({ ...stepErrors('business', d), ...stepErrors('location', d) });

/** Request body for PUT /api/business/profile. */
export const businessDetailsPayload = (d: SignupDraft) => (signupPayload(d) as { businessProfile: Record<string, unknown> }).businessProfile;
