'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/lib/api-client';
import { uploadMedia } from '@/lib/upload-client';
import { GENDERS, birthYearOptions, countryNames } from '@/lib/demographics';
import ui from '@/app/venture/ui.module.css';

interface Form {
  fullName: string;
  username: string;
  bio: string;
  websiteUrl: string;
  country: string;
  avatarUrl: string | null;
  birthYear: string;
  gender: string;
}

/** Edit profile: saved for real (it used to show a "saved" alert without saving). */
export default function EditProfilePage() {
  const router = useRouter();
  const { user, updateProfile } = useAuth();
  const [form, setForm] = useState<Form | null>(null);
  const [formFor, setFormFor] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<number | null>(null);
  const [usernameState, setUsernameState] = useState<{ checking: boolean; available?: boolean; reason?: string | null }>({ checking: false });
  const fileInput = useRef<HTMLInputElement>(null);
  const isBusiness = user?.role === 'business';

  // Fill the form when the account loads or changes (adjust-state-on-prop-change pattern).
  if (user && formFor !== user.id) {
    setFormFor(user.id);
    setForm({
      fullName: user.fullName,
      username: user.username,
      bio: user.bio ?? '',
      websiteUrl: user.websiteUrl ?? '',
      country: user.country ?? '',
      avatarUrl: user.avatarUrl ?? null,
      birthYear: user.birthYear ? String(user.birthYear) : '',
      gender: user.gender ?? '',
    });
  }

  // Live username availability.
  const wanted = form?.username.trim().toLowerCase() ?? '';
  useEffect(() => {
    if (!user || !wanted || wanted === user.username) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      const r = await apiFetch<{ available: boolean; reason: string | null }>(`/api/auth/check-username?username=${encodeURIComponent(wanted)}`);
      if (!cancelled && r.ok) setUsernameState({ checking: false, available: r.data.available, reason: r.data.reason });
    }, 450);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [wanted, user]);

  if (!user || !form) return <p className={ui.muted}>Loading…</p>;
  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    setForm({ ...form, [k]: v });
    setErrors((e) => ({ ...e, [k]: '' }));
    setStatus(null);
    if (k === 'username') setUsernameState({ checking: true });
  };

  async function pickPhoto(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) return setErrors((e) => ({ ...e, avatarUrl: 'Choose a photo.' }));
    setUploading(0);
    const r = await uploadMedia([file], setUploading);
    setUploading(null);
    if (fileInput.current) fileInput.current.value = '';
    if (!r.ok) return setErrors((e) => ({ ...e, avatarUrl: r.message }));
    set('avatarUrl', r.media[0].url);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    const result = await updateProfile({
      fullName: form.fullName,
      username: form.username.trim().toLowerCase(),
      bio: form.bio,
      websiteUrl: form.websiteUrl.trim() || undefined,
      country: form.country,
      avatarUrl: form.avatarUrl,
      ...(isBusiness ? {} : { birthYear: form.birthYear ? Number(form.birthYear) : null, gender: form.gender || null }),
    });
    setSaving(false);
    if (!result.success) {
      const fe = Object.fromEntries(Object.entries(result.fieldErrors ?? {}).map(([k, v]) => [k, v[0]]));
      setErrors(fe);
      return setStatus({ ok: false, text: result.error ?? 'Could not save.' });
    }
    setStatus({ ok: true, text: 'Profile saved.' });
  }

  const err = (k: string) => (errors[k] ? <p className={ui.error} role="alert" id={`e-${k}`}>{errors[k]}</p> : null);
  const usernameChanged = wanted !== user.username;

  return (
    <div style={{ display: 'grid', gap: 20, maxWidth: 640 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <button type="button" onClick={() => router.push('/settings')} aria-label="Back to settings" className={ui.secondary} style={{ width: 44, padding: 0, borderRadius: '50%' }}>
          ‹
        </button>
        <div>
          <h2 className={ui.title} style={{ fontSize: 22 }}>Edit profile</h2>
          <p className={ui.muted}>
            {isBusiness ? 'Your account basics. Business details, hours and photos are in your ' : 'What people see on your profile.'}
            {isBusiness && <Link href="/venture/profile">business dashboard</Link>}
          </p>
        </div>
      </div>

      <form className={ui.card} onSubmit={save} noValidate>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{ width: 72, height: 72, borderRadius: '50%', overflow: 'hidden', background: 'var(--brand-gradient)', color: '#fff', fontWeight: 800, fontSize: 28, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
            {form.avatarUrl ? <img src={form.avatarUrl} alt="Your profile photo" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : form.fullName.charAt(0).toUpperCase()}
          </div>
          <div className={ui.actions}>
            <button type="button" className={ui.secondary} onClick={() => fileInput.current?.click()} disabled={uploading !== null}>
              {uploading !== null ? `Uploading ${Math.round(uploading * 100)}%` : 'Change photo'}
            </button>
            {form.avatarUrl && (
              <button type="button" className={ui.ghost} onClick={() => set('avatarUrl', null)}>
                Remove
              </button>
            )}
          </div>
          <input ref={fileInput} type="file" accept="image/*" hidden onChange={(e) => pickPhoto(e.target.files)} />
        </div>
        {err('avatarUrl')}

        <label className={ui.field}>
          Name
          <input className={ui.input} value={form.fullName} maxLength={100} onChange={(e) => set('fullName', e.target.value)} autoComplete="name" aria-invalid={!!errors.fullName} />
          {err('fullName')}
        </label>
        <label className={ui.field}>
          Username
          <input className={ui.input} value={form.username} maxLength={30} onChange={(e) => set('username', e.target.value)} autoCapitalize="none" autoComplete="username" aria-invalid={!!errors.username} />
          {usernameChanged && !errors.username && (
            <span className={usernameState.available ? ui.ok : usernameState.checking ? ui.muted : ui.error} aria-live="polite">
              {usernameState.checking ? 'Checking…' : usernameState.available ? `@${wanted} is available` : usernameState.reason}
            </span>
          )}
          {err('username')}
        </label>
        <label className={ui.field}>
          Bio <small>({form.bio.length}/300)</small>
          <textarea className={ui.textarea} value={form.bio} maxLength={300} onChange={(e) => set('bio', e.target.value)} placeholder="Where do you love to travel?" />
        </label>
        <label className={ui.field}>
          Website <small>(optional)</small>
          <input className={ui.input} type="url" inputMode="url" value={form.websiteUrl} onChange={(e) => set('websiteUrl', e.target.value)} placeholder="https://" aria-invalid={!!errors.websiteUrl} />
          {err('websiteUrl')}
        </label>
        <label className={ui.field}>
          Country <small>(optional)</small>
          <select className={ui.select} value={form.country} onChange={(e) => set('country', e.target.value)}>
            <option value="">Not set</option>
            {countryNames().map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </label>

        {!isBusiness && (
          <fieldset style={{ border: '1px solid var(--card-border)', borderRadius: 14, padding: 14, margin: 0, display: 'grid', gap: 12 }}>
            <legend style={{ padding: '0 6px', fontWeight: 800, fontSize: 14 }}>About you (optional)</legend>
            <p className={ui.muted}>
              Never shown on your profile. Businesses only see anonymous totals, like “35% of visitors are 25–34”, and only when at least 5 people are in a group.
            </p>
            <div className={ui.fieldRow}>
              <label className={ui.field}>
                Birth year
                <select className={ui.select} value={form.birthYear} onChange={(e) => set('birthYear', e.target.value)} aria-invalid={!!errors.birthYear}>
                  <option value="">Prefer not to say</option>
                  {birthYearOptions().map((y) => (
                    <option key={y} value={y}>{y}</option>
                  ))}
                </select>
                {err('birthYear')}
              </label>
              <label className={ui.field}>
                Gender
                <select className={ui.select} value={form.gender} onChange={(e) => set('gender', e.target.value)}>
                  <option value="">Prefer not to say</option>
                  {GENDERS.map(([v, label]) => (
                    <option key={v} value={v}>{label}</option>
                  ))}
                </select>
              </label>
            </div>
          </fieldset>
        )}

        <p className={ui.muted}>Email: {user.email} (changing your email isn’t available yet).</p>
        {status && <p className={status.ok ? ui.ok : ui.error} role="status">{status.text}</p>}
        <div className={ui.actions}>
          <button type="submit" className={ui.primary} disabled={saving || uploading !== null || (usernameChanged && usernameState.available === false)}>
            {saving ? 'Saving…' : 'Save profile'}
          </button>
          <Link href={`/u/${user.username}`} className={ui.secondary}>View profile</Link>
        </div>
      </form>
    </div>
  );
}
