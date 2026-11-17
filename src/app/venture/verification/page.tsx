'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import AccountBadge from '@/components/account/AccountBadge';
import { useAuth } from '@/context/AuthContext';
import {
  ACCOUNT_KINDS,
  REGISTRATION_LABEL,
  businessDetailsErrors,
  businessDetailsPayload,
  draftFromBusiness,
  type BusinessKind,
  type SignupDraft,
} from '@/lib/account-types';
import styles from '@/app/signup/signup.module.css';
import page from './verification.module.css';

const LocationPicker = dynamic(() => import('@/components/forms/LocationPicker'), {
  ssr: false,
  loading: () => <div className={page.mapLoading}>Loading map…</div>,
});

type Errors = Partial<Record<keyof SignupDraft, string>>;

/** Business details: edit and (re)submit for verification. */
export default function BusinessVerificationPage() {
  const { user, updateBusinessProfile } = useAuth();
  const bp = user?.businessProfile;
  const [draft, setDraft] = useState<SignupDraft | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [suggestedAddress, setSuggestedAddress] = useState<string | null>(null);

  if (!user || !bp) return null;
  const d = draft ?? draftFromBusiness(bp);
  const verification = bp.verificationStatus ?? 'unverified';

  const set = <K extends keyof SignupDraft>(key: K, value: SignupDraft[K]) => {
    setDraft({ ...d, [key]: value });
    setErrors((e) => ({ ...e, [key]: undefined }));
    setStatus(null);
  };
  const fieldProps = (key: keyof SignupDraft) => ({
    id: `f-${key}`,
    'aria-invalid': errors[key] ? true : undefined,
    'aria-describedby': errors[key] ? `e-${key}` : undefined,
  });
  const fieldError = (k: keyof SignupDraft) =>
    errors[k] ? (
      <p className={styles.error} id={`e-${k}`} role="alert">
        {errors[k]}
      </p>
    ) : null;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const found = businessDetailsErrors(d);
    setErrors(found);
    if (Object.keys(found).length) {
      document.getElementById(`f-${Object.keys(found)[0]}`)?.focus();
      return;
    }
    setSaving(true);
    const result = await updateBusinessProfile(businessDetailsPayload(d));
    setSaving(false);
    if (!result.success) {
      setStatus({ ok: false, text: result.error ?? 'Could not save.' });
      return;
    }
    setDraft(null);
    setStatus({
      ok: true,
      text: result.resubmitted ? 'Saved and sent for review. We’ll notify you when it’s checked.' : 'Your business details are saved.',
    });
  }

  const submitLabel = verification === 'rejected' || verification === 'unverified' ? 'Save and resubmit' : 'Save details';

  return (
    <div className={page.page}>
      <div className={page.header}>
        <Link href="/venture/dashboard" className={page.back} aria-label="Back to dashboard">
          ‹
        </Link>
        <div>
          <h2 className={page.title}>Business details</h2>
          <div className={page.badgeRow}>
            <AccountBadge kind={bp.businessType} size="sm" verification={verification} />
            {verification === 'rejected' && <span className={page.rejectedTag}>Needs changes</span>}
          </div>
        </div>
      </div>

      {verification === 'rejected' && bp.reviewNote && (
        <p className={page.note} role="alert">
          <strong>Reviewer’s note:</strong> {bp.reviewNote}
        </p>
      )}
      {verification === 'verified' && (
        <p className={page.info}>Changing your name, type, registration, GSTIN, address or pin sends your profile for a quick re-check.</p>
      )}

      <form className={page.form} onSubmit={save} noValidate>
        <fieldset className={page.section}>
          <legend>About your business</legend>
          <label className={styles.field}>
            <span>Type</span>
            <select {...fieldProps('kind')} value={d.kind ?? 'agency'} onChange={(e) => set('kind', e.target.value as BusinessKind)}>
              {(['agency', 'hotel', 'restaurant'] as const).map((k) => (
                <option key={k} value={k}>
                  {ACCOUNT_KINDS[k].label}
                </option>
              ))}
            </select>
          </label>
          <label className={styles.field}>
            <span>Business name</span>
            <input {...fieldProps('businessName')} value={d.businessName} onChange={(e) => set('businessName', e.target.value)} maxLength={100} />
            {fieldError('businessName')}
          </label>
          <label className={styles.field}>
            <span>{REGISTRATION_LABEL[(d.kind as BusinessKind) ?? 'agency']}</span>
            <input {...fieldProps('registrationNumber')} value={d.registrationNumber} onChange={(e) => set('registrationNumber', e.target.value)} maxLength={100} />
            {fieldError('registrationNumber')}
          </label>
          <label className={styles.field}>
            <span>
              GSTIN <small>(optional)</small>
            </span>
            <input {...fieldProps('gstNumber')} value={d.gstNumber} onChange={(e) => set('gstNumber', e.target.value.toUpperCase())} maxLength={15} autoCapitalize="characters" />
            {fieldError('gstNumber')}
          </label>
          <label className={styles.field}>
            <span>Contact number for travellers</span>
            <input {...fieldProps('businessPhone')} type="tel" inputMode="tel" value={d.businessPhone} onChange={(e) => set('businessPhone', e.target.value)} />
            {fieldError('businessPhone')}
          </label>
          <label className={styles.field}>
            <span>
              Website <small>(optional)</small>
            </span>
            <input {...fieldProps('websiteUrl')} type="url" inputMode="url" value={d.websiteUrl} onChange={(e) => set('websiteUrl', e.target.value)} placeholder="https://" />
            {fieldError('websiteUrl')}
          </label>
        </fieldset>

        <fieldset className={page.section}>
          <legend>Location</legend>
          <LocationPicker
            latitude={d.latitude}
            longitude={d.longitude}
            onPick={(lat, lon) => {
              setDraft((cur) => ({ ...(cur ?? d), latitude: lat, longitude: lon }));
              setErrors((e) => ({ ...e, latitude: undefined }));
            }}
            onAddressSuggestion={setSuggestedAddress}
          />
          {fieldError('latitude')}
          <label className={styles.field}>
            <span>Full address</span>
            <textarea {...fieldProps('address')} rows={3} value={d.address} onChange={(e) => set('address', e.target.value)} maxLength={255} />
            {fieldError('address')}
          </label>
          {suggestedAddress && suggestedAddress !== d.address && (
            <button type="button" className={page.suggestion} onClick={() => set('address', suggestedAddress)}>
              Use the address at the pin: {suggestedAddress}
            </button>
          )}
        </fieldset>

        {status && (
          <p className={status.ok ? page.ok : styles.formError} role="status">
            {status.text}
          </p>
        )}
        <div className={page.actions}>
          <button type="submit" className={styles.primary} disabled={saving}>
            {saving ? 'Saving…' : submitLabel}
          </button>
        </div>
      </form>
    </div>
  );
}
