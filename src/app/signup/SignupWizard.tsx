'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import Logo from '@/components/Logo';
import AccountBadge from '@/components/account/AccountBadge';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/lib/api-client';
import {
  ACCOUNT_KINDS,
  EMPTY_DRAFT,
  passwordChecks,
  REGISTRATION_LABEL,
  signupPayload,
  stepErrors,
  stepsFor,
  type AccountKind,
  type BusinessKind,
  type SignupDraft,
  type SignupStep,
} from '@/lib/account-types';
import { GENDERS, birthYearOptions } from '@/lib/demographics';
import styles from './signup.module.css';

const LocationPicker = dynamic(() => import('@/components/forms/LocationPicker'), {
  ssr: false,
  loading: () => <div className={styles.mapLoading}>Loading map…</div>,
});

type Errors = Partial<Record<keyof SignupDraft, string>>;

const STEP_TITLES: Record<SignupStep, string> = {
  role: 'How will you use Travora?',
  kind: 'Which fits you best?',
  business: 'About your business',
  location: 'Where are you?',
  profile: 'Create your login',
};

const PASSWORD_RULES: [keyof ReturnType<typeof passwordChecks>, string][] = [
  ['length', 'At least 8 characters'],
  ['upper', 'An uppercase letter'],
  ['lower', 'A lowercase letter'],
  ['number', 'A number'],
  ['symbol', 'A symbol, like ! or #'],
];

function ChoiceCard({ selected, title, text, icon, onSelect, children }: { selected: boolean; title: string; text: string; icon: React.ReactNode; onSelect: () => void; children?: React.ReactNode }) {
  return (
    <button type="button" className={`${styles.choice} ${selected ? styles.choiceOn : ''}`} aria-pressed={selected} onClick={onSelect}>
      <span className={styles.choiceIcon} aria-hidden="true">{icon}</span>
      <span className={styles.choiceText}>
        <strong>{title}</strong>
        <span>{text}</span>
        {children}
      </span>
      <span className={styles.radio} aria-hidden="true" />
    </button>
  );
}

const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);

export default function SignupWizard() {
  const router = useRouter();
  const params = useSearchParams();
  const addingAccount = params.get('add') === '1';
  const { user, loading, signup } = useAuth();

  const [draft, setDraft] = useState<SignupDraft>(EMPTY_DRAFT);
  const [stepIndex, setStepIndex] = useState(0);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [usernameStatus, setUsernameStatus] = useState<{ checked: string; available: boolean; reason: string | null } | null>(null);
  const [suggestedAddress, setSuggestedAddress] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const steps = stepsFor(draft.role);
  const step = steps[stepIndex];

  // Already signed in (and not adding another account): go to the app.
  useEffect(() => {
    if (!loading && user && !addingAccount) router.replace(user.role === 'business' ? '/venture/dashboard' : '/');
  }, [loading, user, addingAccount, router]);

  // Move focus to the new step's heading for screen readers and keyboards.
  useEffect(() => {
    headingRef.current?.focus();
  }, [stepIndex]);

  // Live username availability.
  const username = draft.username.trim().toLowerCase();
  useEffect(() => {
    if (step !== 'profile' || !/^[a-z0-9._]{3,30}$/.test(username)) return;
    const timer = setTimeout(async () => {
      const { ok, data } = await apiFetch<{ available: boolean; reason: string | null }>(`/api/auth/check-username?username=${encodeURIComponent(username)}`);
      if (ok) setUsernameStatus({ checked: username, available: data.available, reason: data.reason });
    }, 450);
    return () => clearTimeout(timer);
  }, [username, step]);
  const usernameState = usernameStatus?.checked === username ? usernameStatus : null;

  const set = <K extends keyof SignupDraft>(key: K, value: SignupDraft[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }));
  };

  function chooseRole(role: SignupDraft['role']) {
    setDraft((d) => ({ ...d, role, kind: d.role === role ? d.kind : null }));
    setErrors({});
  }

  function back() {
    setFormError(null);
    setErrors({});
    if (stepIndex === 0) router.push('/');
    else setStepIndex((i) => i - 1);
  }

  async function next(e?: React.FormEvent) {
    e?.preventDefault();
    setFormError(null);
    const found = stepErrors(step, draft);
    if (step === 'profile' && usernameState && !usernameState.available) found.username = usernameState.reason ?? 'That username is taken.';
    if (Object.keys(found).length) {
      setErrors(found);
      const first = Object.keys(found)[0];
      document.getElementById(`f-${first}`)?.focus();
      return;
    }
    if (stepIndex < steps.length - 1) {
      setStepIndex((i) => i + 1);
      return;
    }
    setSubmitting(true);
    const result = await signup(signupPayload(draft));
    setSubmitting(false);
    if (!result.success) {
      setFormError(result.error ?? 'We couldn’t create your account. Please try again.');
      return;
    }
    router.replace(draft.role === 'business' ? '/venture/dashboard' : '/');
  }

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

  const kindChoices: AccountKind[] = draft.role === 'business' ? ['agency', 'hotel', 'restaurant'] : ['normal', 'vlogger'];
  const kindIcons: Record<AccountKind, string> = {
    normal: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0',
    vlogger: 'M4 7h11v10H4zM15 10l5-3v10l-5-3',
    agency: 'M3 12l18-8-8 18-2-8-8-2Z',
    hotel: 'M3 20V8l9-4 9 4v12M8 20v-5h8v5',
    restaurant: 'M7 3v8a2 2 0 0 0 2 2v8M5 3v6M9 3v6M17 21V3c-2 0-3 3-3 7h3',
  };
  const checks = passwordChecks(draft.password);
  const isLast = stepIndex === steps.length - 1;

  return (
    <main className={styles.page}>
      <div className={styles.card}>
        <header className={styles.header}>
          <Link href="/" className={styles.brand} aria-label="Travora home">
            <Logo width={72} />
          </Link>
          <div className={styles.progress} aria-hidden="true">
            <span style={{ width: `${((stepIndex + 1) / steps.length) * 100}%` }} />
          </div>
          <p className={styles.stepCount}>
            Step {stepIndex + 1} of {steps.length}
            {draft.kind && <AccountBadge kind={draft.kind} />}
          </p>
          <h1 ref={headingRef} tabIndex={-1} className={styles.title}>
            {addingAccount && step === 'role' ? 'Add another account' : STEP_TITLES[step]}
          </h1>
        </header>

        <form className={styles.form} onSubmit={next} noValidate>
          {step === 'role' && (
            <div className={styles.choices} role="radiogroup" aria-label="Account type">
              <ChoiceCard
                selected={draft.role === 'traveller'}
                title="I’m a traveller"
                text="Share trips, follow creators, and plan journeys with the AI trip planner."
                icon={<Icon d="M2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20" />}
                onSelect={() => chooseRole('traveller')}
              />
              <ChoiceCard
                selected={draft.role === 'business'}
                title="I run a travel business"
                text="Agencies, hotels and restaurants: reach travellers who are planning trips right now."
                icon={<Icon d="M3 21h18M5 21V7l7-4 7 4v14M9 9h.01M15 9h.01M9 13h.01M15 13h.01M10 21v-4h4v4" />}
                onSelect={() => chooseRole('business')}
              />
              {fieldError('role')}
            </div>
          )}

          {step === 'kind' && (
            <div className={styles.choices} role="radiogroup" aria-label="Account kind">
              {kindChoices.map((k) => (
                <ChoiceCard key={k} selected={draft.kind === k} title={ACCOUNT_KINDS[k].label} text={ACCOUNT_KINDS[k].description} icon={<Icon d={kindIcons[k]} />} onSelect={() => set('kind', k)}>
                  {k === 'vlogger' && <em className={styles.note}>You can switch between Personal and Creator any time in Settings.</em>}
                </ChoiceCard>
              ))}
              {draft.role === 'business' && <p className={styles.help}>Business accounts are public, so travellers can find and trust you.</p>}
              {fieldError('kind')}
            </div>
          )}

          {step === 'business' && draft.kind && (
            <div className={styles.fields}>
              <label className={styles.field}>
                <span>Business name</span>
                <input {...fieldProps('businessName')} value={draft.businessName} onChange={(e) => set('businessName', e.target.value)} autoComplete="organization" maxLength={100} />
                {fieldError('businessName')}
              </label>
              <label className={styles.field}>
                <span>{REGISTRATION_LABEL[draft.kind as BusinessKind]}</span>
                <input {...fieldProps('registrationNumber')} value={draft.registrationNumber} onChange={(e) => set('registrationNumber', e.target.value)} maxLength={100} />
                {fieldError('registrationNumber')}
              </label>
              <label className={styles.field}>
                <span>
                  GSTIN <small>(optional)</small>
                </span>
                <input {...fieldProps('gstNumber')} value={draft.gstNumber} onChange={(e) => set('gstNumber', e.target.value.toUpperCase())} placeholder="e.g. 29ABCDE1234F1ZW" maxLength={15} autoCapitalize="characters" />
                {fieldError('gstNumber')}
              </label>
              <label className={styles.field}>
                <span>Contact number for travellers</span>
                <input {...fieldProps('businessPhone')} type="tel" inputMode="tel" value={draft.businessPhone} onChange={(e) => set('businessPhone', e.target.value)} autoComplete="tel" placeholder="+91 98450 00000" />
                {fieldError('businessPhone')}
              </label>
              <label className={styles.field}>
                <span>
                  Website <small>(optional)</small>
                </span>
                <input {...fieldProps('websiteUrl')} type="url" inputMode="url" value={draft.websiteUrl} onChange={(e) => set('websiteUrl', e.target.value)} placeholder="https://" autoComplete="url" />
                {fieldError('websiteUrl')}
              </label>
              <fieldset className={styles.fieldset}>
                <legend>How do travellers book with you?</legend>
                {(
                  [
                    ['direct', 'They send an enquiry on Travora', 'You reply in your Travora inbox.'],
                    ['redirect', 'They book on my website or phone', 'Travora sends them to your link or number.'],
                  ] as const
                ).map(([value, title, text]) => (
                  <label key={value} className={`${styles.option} ${draft.bookingModel === value ? styles.optionOn : ''}`}>
                    <input type="radio" name="bookingModel" value={value} checked={draft.bookingModel === value} onChange={() => set('bookingModel', value)} />
                    <span>
                      <strong>{title}</strong>
                      <small>{text}</small>
                    </span>
                  </label>
                ))}
              </fieldset>
              <p className={styles.help}>Your profile shows “Verification pending” until we check these details.</p>
            </div>
          )}

          {step === 'location' && (
            <div className={styles.fields}>
              <LocationPicker
                latitude={draft.latitude}
                longitude={draft.longitude}
                onPick={(lat, lon) => {
                  setDraft((d) => ({ ...d, latitude: lat, longitude: lon }));
                  setErrors((e) => ({ ...e, latitude: undefined }));
                }}
                onAddressSuggestion={(a) => setSuggestedAddress(a)}
              />
              {fieldError('latitude')}
              <label className={styles.field}>
                <span>Full address</span>
                <textarea {...fieldProps('address')} rows={3} value={draft.address} onChange={(e) => set('address', e.target.value)} autoComplete="street-address" maxLength={255} />
                {fieldError('address')}
              </label>
              {suggestedAddress && suggestedAddress !== draft.address && (
                <button type="button" className={styles.suggestion} onClick={() => set('address', suggestedAddress)}>
                  Use the address at the pin: <span>{suggestedAddress}</span>
                </button>
              )}
            </div>
          )}

          {step === 'profile' && (
            <div className={styles.fields}>
              <label className={styles.field}>
                <span>{draft.role === 'business' ? 'Account owner’s full name' : 'Full name'}</span>
                <input {...fieldProps('fullName')} value={draft.fullName} onChange={(e) => set('fullName', e.target.value)} autoComplete="name" maxLength={100} />
                {fieldError('fullName')}
              </label>
              <label className={styles.field}>
                <span>Username</span>
                <div className={styles.prefixed}>
                  <span aria-hidden="true">@</span>
                  <input {...fieldProps('username')} value={draft.username} onChange={(e) => set('username', e.target.value.replace(/\s/g, ''))} autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={30} />
                </div>
                {!errors.username && usernameState && (
                  <p className={usernameState.available ? styles.ok : styles.error} aria-live="polite">
                    {usernameState.available ? `@${username} is available` : usernameState.reason}
                  </p>
                )}
                {fieldError('username')}
              </label>
              <label className={styles.field}>
                <span>Email</span>
                <input {...fieldProps('email')} type="email" inputMode="email" value={draft.email} onChange={(e) => set('email', e.target.value)} autoComplete="email" autoCapitalize="none" />
                {fieldError('email')}
              </label>
              <label className={styles.field}>
                <span>
                  Phone <small>(optional)</small>
                </span>
                <input {...fieldProps('phone')} type="tel" inputMode="tel" value={draft.phone} onChange={(e) => set('phone', e.target.value)} autoComplete="tel" />
                {fieldError('phone')}
              </label>
              <label className={styles.field}>
                <span>Password</span>
                <div className={styles.prefixed}>
                  <input {...fieldProps('password')} type={showPassword ? 'text' : 'password'} value={draft.password} onChange={(e) => set('password', e.target.value)} autoComplete="new-password" maxLength={128} />
                  <button type="button" className={styles.reveal} onClick={() => setShowPassword((s) => !s)} aria-label={showPassword ? 'Hide password' : 'Show password'}>
                    {showPassword ? 'Hide' : 'Show'}
                  </button>
                </div>
                <ul className={styles.rules} aria-label="Password rules">
                  {PASSWORD_RULES.map(([key, label]) => (
                    <li key={key} className={checks[key] ? styles.ruleOk : undefined}>
                      {checks[key] ? '✓' : '○'} {label}
                    </li>
                  ))}
                </ul>
                {fieldError('password')}
              </label>

              {draft.role === 'traveller' && (
                <fieldset className={styles.optional}>
                  <legend>
                    About you <small>(optional)</small>
                  </legend>
                  <p className={styles.help}>Never shown on your profile. Businesses only see anonymous totals.</p>
                  <div className={styles.twoCol}>
                    <label className={styles.field}>
                      <span>Birth year</span>
                      <select id="f-birthYear" value={draft.birthYear} onChange={(e) => set('birthYear', e.target.value)}>
                        <option value="">Prefer not to say</option>
                        {birthYearOptions().map((y) => (
                          <option key={y} value={y}>{y}</option>
                        ))}
                      </select>
                    </label>
                    <label className={styles.field}>
                      <span>Gender</span>
                      <select id="f-gender" value={draft.gender} onChange={(e) => set('gender', e.target.value)}>
                        <option value="">Prefer not to say</option>
                        {GENDERS.map(([v, label]) => (
                          <option key={v} value={v}>{label}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                </fieldset>
              )}

              {draft.kind === 'normal' && (
                <label className={styles.toggleRow}>
                  <span>
                    <strong>Private account</strong>
                    <small>Only people you approve can see your posts and stories. You can change this later.</small>
                  </span>
                  <input id="f-isPrivate" type="checkbox" role="switch" checked={draft.isPrivate} onChange={(e) => set('isPrivate', e.target.checked)} className={styles.switch} />
                </label>
              )}
              {draft.kind === 'vlogger' && <p className={styles.help}>Creator accounts are public so your vlogs can be discovered.</p>}

              <label className={styles.checkRow}>
                <input id="f-acceptTerms" type="checkbox" checked={draft.acceptTerms} onChange={(e) => set('acceptTerms', e.target.checked)} />
                <span>I agree to Travora’s Terms and Privacy Policy.</span>
              </label>
              {fieldError('acceptTerms')}
            </div>
          )}

          {formError && (
            <p className={styles.formError} role="alert">
              {formError}
            </p>
          )}

          <div className={styles.actions}>
            <button type="button" className={styles.secondary} onClick={back}>
              {stepIndex === 0 ? 'Cancel' : 'Back'}
            </button>
            <button type="submit" className={styles.primary} disabled={submitting}>
              {isLast ? (submitting ? 'Creating account…' : 'Create account') : 'Continue'}
            </button>
          </div>
        </form>

        <p className={styles.footer}>
          Already have an account? <Link href="/">Log in</Link>
        </p>
      </div>
    </main>
  );
}
