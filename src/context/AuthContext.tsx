'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch, errorMessage, refreshSession } from '@/lib/api-client';

// --- Types (mirror toClientUser / SavedAccount in src/lib/server/auth.ts) ---

interface BusinessProfile {
  businessType: 'agency' | 'hotel' | 'restaurant';
  businessName: string;
  registrationNumber: string;
  gstNumber?: string | null;
  phone: string;
  address: string;
  latitude?: number | null;
  longitude?: number | null;
  websiteUrl?: string | null;
  bookingModel: 'direct' | 'redirect';
  verificationStatus?: 'unverified' | 'pending' | 'verified' | 'rejected';
  submittedAt?: string | null;
  reviewedAt?: string | null;
  reviewNote?: string | null;
}

export interface User {
  id: string;
  username: string;
  email: string;
  fullName: string;
  phone?: string | null;
  avatarUrl?: string | null;
  bio?: string | null;
  websiteUrl?: string | null;
  country?: string | null;
  role: 'traveller' | 'business';
  travellerType?: 'normal' | 'vlogger';
  isPrivate: boolean;
  isVerified: boolean;
  isAdmin?: boolean;
  birthYear?: number | null;
  gender?: 'woman' | 'man' | 'non_binary' | 'other' | null;
  businessProfile?: BusinessProfile;
}

export interface SavedAccount {
  userId: string;
  username: string;
  fullName: string;
  avatarUrl?: string | null;
  role: 'traveller' | 'business';
  travellerType?: 'normal' | 'vlogger';
  businessName?: string;
  isActive: boolean;
  lastActiveAt: string;
  sessionExpired: boolean;
}

type Result = { success: boolean; error?: string };

interface AuthContextType {
  user: User | null;
  savedAccounts: SavedAccount[];
  loading: boolean;
  login: (identifier: string, password: string) => Promise<Result>;
  signup: (signupData: Record<string, unknown>) => Promise<Result>;
  logout: (userId?: string) => Promise<void>;
  logoutAll: () => Promise<void>;
  switchAccount: (userId: string) => Promise<Result>;
  removeAccount: (userId: string) => Promise<void>;
  refreshSavedAccounts: () => Promise<void>;
  updateTravellerType: (type: 'normal' | 'vlogger', opts?: { isPrivate?: boolean }) => Promise<Result>;
  setPrivacy: (isPrivate: boolean) => Promise<Result>;
  /** Saves your profile (name, username, bio, website, country, photo, birth year, gender). */
  updateProfile: (fields: Record<string, unknown>) => Promise<Result & { fieldErrors?: Record<string, string[]> }>;
  /** Saves business details; a rejected business is resubmitted for review. */
  updateBusinessProfile: (profile: Record<string, unknown>) => Promise<Result & { resubmitted?: boolean; fieldErrors?: Record<string, string[]> }>;
  forgotPassword: (identifier: string) => Promise<Result & { message?: string }>;
  verifyOtp: (identifier: string, otp: string) => Promise<Result>;
  resetPassword: (identifier: string, otp: string, newPassword: string) => Promise<Result>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

/** Access tokens live 15 minutes; refresh a little before they expire while the app is open. */
const KEEPALIVE_MS = 12 * 60 * 1000;

/** Tokens used to live in localStorage; remove any left over from older versions. */
function purgeLegacyStorage() {
  try {
    for (const key of ['travora_token', 'travora_access_token', 'travora_refresh_token', 'travora_device_id', 'travora_sessions', 'travora_active_user_id']) {
      localStorage.removeItem(key);
    }
  } catch {
    // Storage can be unavailable (private mode); nothing to clean.
  }
}

type UserResponse = { user?: User | null; accounts?: SavedAccount[] };

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [savedAccounts, setSavedAccounts] = useState<SavedAccount[]>([]);
  const [loading, setLoading] = useState(true);

  const refreshSavedAccounts = useCallback(async () => {
    const r = await apiFetch<UserResponse>('/api/auth/saved-accounts');
    if (r.ok) setSavedAccounts(r.data.accounts ?? []);
  }, []);

  /** Applies a response that may carry a new active user and/or account list. */
  const applySession = useCallback(
    async (data: UserResponse) => {
      setUser(data.user ?? null);
      if (data.accounts) setSavedAccounts(data.accounts);
      else await refreshSavedAccounts();
    },
    [refreshSavedAccounts],
  );

  useEffect(() => {
    purgeLegacyStorage();
    let cancelled = false;
    (async () => {
      const me = await apiFetch<UserResponse>('/api/auth/me');
      if (cancelled) return;
      setUser(me.ok ? (me.data.user ?? null) : null);
      await refreshSavedAccounts();
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshSavedAccounts]);

  // Keep the short-lived access cookie fresh while the user is active.
  useEffect(() => {
    if (!user) return;
    const keepAlive = async () => {
      if (document.visibilityState === 'visible' && !(await refreshSession())) setUser(null);
    };
    const timer = window.setInterval(keepAlive, KEEPALIVE_MS);
    document.addEventListener('visibilitychange', keepAlive);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', keepAlive);
    };
  }, [user]);

  const login = async (identifier: string, password: string): Promise<Result> => {
    const r = await apiFetch<UserResponse>('/api/auth/login', { method: 'POST', json: { identifier, password } });
    if (!r.ok) return { success: false, error: errorMessage(r, 'Login failed. Please try again.') };
    await applySession(r.data);
    return { success: true };
  };

  const signup = async (signupData: Record<string, unknown>): Promise<Result> => {
    const r = await apiFetch<UserResponse>('/api/auth/signup', { method: 'POST', json: signupData });
    if (!r.ok) {
      const firstFieldError = r.data.details && Object.values(r.data.details).flat()[0];
      return { success: false, error: firstFieldError ? `${errorMessage(r, 'Signup failed.')} ${firstFieldError}` : errorMessage(r, 'Signup failed.') };
    }
    await applySession(r.data);
    return { success: true };
  };

  const switchAccount = async (userId: string): Promise<Result> => {
    const r = await apiFetch<UserResponse>('/api/auth/switch-account', { method: 'POST', json: { targetUserId: userId } });
    if (!r.ok) return { success: false, error: errorMessage(r, 'Could not switch accounts.') };
    await applySession(r.data);
    return { success: true };
  };

  const removeAccount = async (userId: string) => {
    const r = await apiFetch<UserResponse>('/api/auth/remove-account', { method: 'DELETE', json: { targetUserId: userId } });
    if (!r.ok) return;
    if (r.data.user !== undefined) setUser(r.data.user);
    setSavedAccounts(r.data.accounts ?? []);
  };

  const logout = async (userIdToLogout?: string) => {
    const targetId = userIdToLogout || user?.id;
    if (!targetId) return;
    if (targetId !== user?.id) {
      await removeAccount(targetId);
      return;
    }
    const r = await apiFetch<UserResponse>('/api/auth/logout', { method: 'POST' });
    await applySession(r.ok ? r.data : { user: null, accounts: [] });
  };

  const logoutAll = async () => {
    await apiFetch('/api/auth/logout-all', { method: 'POST' });
    setUser(null);
    setSavedAccounts([]);
  };

  const updateTravellerType = async (type: 'normal' | 'vlogger', opts: { isPrivate?: boolean } = {}): Promise<Result> => {
    const r = await apiFetch<UserResponse>('/api/user/update', { method: 'PUT', json: { travellerType: type, ...opts } });
    if (!r.ok) return { success: false, error: errorMessage(r, 'Could not update your account type.') };
    if (r.data.user) setUser(r.data.user);
    return { success: true };
  };

  const setPrivacy = async (isPrivate: boolean): Promise<Result> => {
    const r = await apiFetch<UserResponse>('/api/user/privacy', { method: 'PUT', json: { isPrivate } });
    if (!r.ok) return { success: false, error: errorMessage(r, 'Could not update privacy.') };
    if (r.data.user) setUser(r.data.user);
    return { success: true };
  };

  const updateProfile = async (fields: Record<string, unknown>) => {
    const r = await apiFetch<UserResponse>('/api/user/profile', { method: 'PATCH', json: fields });
    if (!r.ok) return { success: false, error: errorMessage(r, 'Could not save your profile.'), fieldErrors: r.data.details as Record<string, string[]> | undefined };
    if (r.data.user) setUser(r.data.user);
    return { success: true };
  };

  const updateBusinessProfile = async (profile: Record<string, unknown>) => {
    const r = await apiFetch<UserResponse & { resubmitted: boolean }>('/api/business/profile', { method: 'PUT', json: profile });
    if (!r.ok) return { success: false, error: errorMessage(r, 'Could not save your business details.'), fieldErrors: r.data.details as Record<string, string[]> | undefined };
    if (r.data.user) setUser(r.data.user);
    return { success: true, resubmitted: r.data.resubmitted };
  };

  const forgotPassword = async (identifier: string) => {
    const r = await apiFetch('/api/auth/forgot-password', { method: 'POST', json: { identifier } });
    return r.ok
      ? { success: true, message: r.data.message }
      : { success: false, error: errorMessage(r, 'Could not send a reset code.') };
  };

  const verifyOtp = async (identifier: string, otp: string): Promise<Result> => {
    const r = await apiFetch('/api/auth/verify-otp', { method: 'POST', json: { identifier, otp } });
    return r.ok ? { success: true } : { success: false, error: errorMessage(r, 'That code didn’t work.') };
  };

  const resetPassword = async (identifier: string, otp: string, newPassword: string): Promise<Result> => {
    const r = await apiFetch('/api/auth/reset-password', { method: 'POST', json: { identifier, otp, newPassword } });
    return r.ok ? { success: true } : { success: false, error: errorMessage(r, 'Could not reset your password.') };
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        savedAccounts,
        loading,
        login,
        signup,
        logout,
        logoutAll,
        switchAccount,
        removeAccount,
        refreshSavedAccounts,
        updateTravellerType,
        setPrivacy,
        updateProfile,
        updateBusinessProfile,
        forgotPassword,
        verifyOtp,
        resetPassword,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
