'use client';

/**
 * DEMO DATA for the business ("Venture") portal, kept in the browser only.
 * These stores let the current mock screens share state; the business
 * rebuild phase replaces them with database tables and APIs.
 */
import { createLocalStore, isArray } from './local-store';

export interface ReferralBooking {
  id: string;
  hotel: string;
  price: number;
  referralCode: string;
  commission: number;
  date: string;
  guests: number;
}

export interface CreatedPackage {
  id: string;
  name: string;
  durationDays: number;
  price: number;
  isFeatured: boolean;
  views: number;
  bookingsCount: number;
  conversionRate: number;
  isGroupTrip: boolean;
  minTravelers?: number | null;
  hostCommission?: number | null;
}

export interface PromoCode {
  code: string;
  creator: string;
  username: string;
  discount: string;
  status: string;
  impressions: number;
  clicks: number;
  bookingsCount: number;
  totalRevenue: number;
  commissionPaid: number;
}

export const bookingsStore = createLocalStore<ReferralBooking[]>('traveholic_bookings', [], isArray);
export const createdPackagesStore = createLocalStore<CreatedPackage[]>('traveholic_created_packages', [], isArray);
export const promoCodesStore = createLocalStore<PromoCode[]>('traveholic_sponsorship_codes', [], isArray);
