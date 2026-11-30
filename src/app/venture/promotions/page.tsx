'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/lib/api-client';
import { endsIn, offerIsLive } from '@/lib/business';
import { AiNotice, Sparkle, askAi, useAiEnabled } from '@/components/ai/ai';
import ui from '../ui.module.css';

interface Offer {
  id: string;
  title: string;
  description: string;
  discountLabel: string | null;
  code: string | null;
  startsAt: string;
  endsAt: string;
}
interface PromoPost {
  id: string;
  caption: string;
  thumbnail: { url: string; type: string } | null;
  createdAt: string;
  promotedUntil: string | null;
  cta: string | null;
  offerId: string | null;
}

const CTA_LABEL: Record<string, string> = { enquire: 'Enquire', book: 'Book', call: 'Call', whatsapp: 'WhatsApp', directions: 'Directions', website: 'Visit website' };
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

export default function PromotionsPage() {
  const { user } = useAuth();
  const verified = user?.businessProfile?.verificationStatus === 'verified';
  const [offers, setOffers] = useState<Offer[] | null>(null);
  const [posts, setPosts] = useState<{ posts: PromoPost[]; maxActive: number } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const reload = () => setReloadKey((k) => k + 1);

  useEffect(() => {
    let cancelled = false;
    Promise.all([apiFetch<{ offers: Offer[] }>('/api/business/offers'), apiFetch<{ posts: PromoPost[]; maxActive: number }>('/api/business/promotions')]).then(([o, p]) => {
      if (cancelled) return;
      if (o.ok) setOffers(o.data.offers);
      if (p.ok) setPosts(p.data);
    });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  return (
    <div className={ui.page}>
      <div className={ui.pageHead}>
        <div>
          <h1 className={ui.title}>Offers & promotions</h1>
          <p className={ui.subtitle}>Run deals with an end date, and promote posts to travellers who don’t follow you yet. Promotions are free during early access.</p>
        </div>
      </div>
      <OffersCard offers={offers} onChanged={reload} />
      <section className={ui.card} aria-labelledby="promo-title">
        <div className={ui.cardHead}>
          <h2 id="promo-title" className={ui.cardTitle}>
            Promote a post
          </h2>
          {posts && <span className={ui.muted}>{posts.posts.filter((p) => p.promotedUntil).length}/{posts.maxActive} running</span>}
        </div>
        <p className={ui.muted}>
          Promoted posts appear in the home feed with a “Promoted” label and your button. Each person sees a promotion at most once every 6 hours. Clicks and
          impressions show in Analytics.
        </p>
        {!verified ? (
          <div className={ui.empty}>
            <strong>Available after verification</strong>
            <Link href="/venture/verification" className={ui.secondary}>
              Check verification status
            </Link>
          </div>
        ) : posts === null ? (
          <p className={ui.muted}>Loading…</p>
        ) : posts.posts.length === 0 ? (
          <div className={ui.empty}>
            <strong>No posts yet</strong>
            Share a photo post from your account first, then promote it here.
            <Link href="/?tab=create" className={ui.secondary}>
              Create a post
            </Link>
          </div>
        ) : (
          <ul className={ui.list}>
            {posts.posts.map((p) => (
              <PromoteRow key={p.id} post={p} offers={(offers ?? []).filter((o) => offerIsLive(o))} onChanged={reload} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function OffersCard({ offers, onChanged }: { offers: Offer[] | null; onChanged: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [form, setForm] = useState({ title: '', description: '', discountLabel: '', code: '', endsOn: inDays(14) });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [now] = useState(() => Date.now());
  const aiOn = useAiEnabled();
  const [idea, setIdea] = useState('');
  const [ideas, setIdeas] = useState<{ title: string; discountLabel: string | null; description: string }[]>([]);
  const [writing, setWriting] = useState(false);

  async function writeWithAi() {
    setWriting(true);
    setError(null);
    const r = await askAi<{ options: { title: string; discountLabel: string | null; description: string }[] }>('/api/ai/business', { task: 'offer_copy', idea });
    setWriting(false);
    if (!r.ok) return setError(r.message);
    setIdeas(r.data.options);
    const first = r.data.options[0];
    if (first) setForm((f) => ({ ...f, title: first.title, discountLabel: first.discountLabel ?? '', description: first.description }));
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const endsAt = new Date(`${form.endsOn}T23:59:00`).toISOString();
    const r = await apiFetch('/api/business/offers', {
      method: 'POST',
      json: { title: form.title, description: form.description, discountLabel: form.discountLabel || undefined, code: form.code || undefined, endsAt },
    });
    setSaving(false);
    if (!r.ok) {
      const first = r.data.details && Object.values(r.data.details)[0]?.[0];
      return setError(first || r.data.message || 'Could not create the offer.');
    }
    dialog.current?.close();
    setForm({ title: '', description: '', discountLabel: '', code: '', endsOn: inDays(14) });
    onChanged();
  }

  async function end(o: Offer) {
    if (!confirm(`End “${o.title}” now?`)) return;
    const r = await apiFetch(`/api/business/offers/${o.id}`, { method: 'DELETE' });
    if (r.ok) onChanged();
  }

  return (
    <section className={ui.card} aria-labelledby="offers-title">
      <div className={ui.cardHead}>
        <h2 id="offers-title" className={ui.cardTitle}>
          Offers and deals
        </h2>
        <button type="button" className={ui.primary} onClick={() => dialog.current?.showModal()}>
          + New offer
        </button>
      </div>
      {offers === null ? (
        <p className={ui.muted}>Loading…</p>
      ) : offers.length === 0 ? (
        <div className={ui.empty}>
          <strong>No offers yet</strong>
          For example “Monsoon special: 20% off weekday stays”, with an end date.
        </div>
      ) : (
        <ul className={ui.list}>
          {offers.map((o) => {
            const live = offerIsLive(o, now);
            const ended = new Date(o.endsAt).getTime() <= now;
            return (
              <li key={o.id} className={ui.row}>
                <div className={ui.rowHead}>
                  <div>
                    <p className={ui.rowTitle}>
                      {o.discountLabel && <span style={{ color: 'var(--primary)' }}>{o.discountLabel} · </span>}
                      {o.title}
                    </p>
                    <div className={ui.meta}>
                      <span className={`${ui.pill} ${live ? ui.pillDone : ui.pillOff}`}>{live ? 'Live' : ended ? 'Ended' : 'Scheduled'}</span>
                      <span>{ended ? `Ended ${new Date(o.endsAt).toLocaleDateString()}` : endsIn(o.endsAt, now)}</span>
                      {o.code && <span>Code: <strong>{o.code}</strong></span>}
                    </div>
                  </div>
                  {!ended && (
                    <button type="button" className={ui.danger} onClick={() => end(o)}>
                      End now
                    </button>
                  )}
                </div>
                {o.description && <p className={ui.text}>{o.description}</p>}
              </li>
            );
          })}
        </ul>
      )}

      <dialog ref={dialog} className={ui.dialog} aria-labelledby="new-offer-title">
        <form className={ui.dialogBody} onSubmit={create} noValidate>
          <h3 id="new-offer-title" className={ui.dialogTitle}>
            New offer
          </h3>
          {aiOn && (
            <div className={ui.row}>
              <label className={ui.field}>
                <span>
                  <Sparkle /> Describe your offer and let AI write it <small>(optional)</small>
                </span>
                <textarea className={ui.textarea} style={{ minHeight: 64 }} value={idea} maxLength={500} onChange={(e) => setIdea(e.target.value)} placeholder="e.g. 20% off sea-view rooms Mon–Thu in December, free breakfast" />
              </label>
              <div className={ui.actions}>
                <button type="button" className={ui.secondary} onClick={writeWithAi} disabled={writing || idea.trim().length < 5}>
                  <Sparkle /> {writing ? 'Writing…' : ideas.length ? 'Write again' : 'Write it for me'}
                </button>
                {ideas.length > 1 &&
                  ideas.map((o, i) => (
                    <button key={i} type="button" className={`${ui.chip} ${form.title === o.title ? ui.chipOn : ''}`} onClick={() => setForm({ ...form, title: o.title, discountLabel: o.discountLabel ?? '', description: o.description })}>
                      Version {i + 1}
                    </button>
                  ))}
              </div>
              <AiNotice />
            </div>
          )}
          <label className={ui.field}>
            Title
            <input className={ui.input} value={form.title} maxLength={100} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Monsoon special on sea-view rooms" />
          </label>
          <div className={ui.fieldRow}>
            <label className={ui.field}>
              Discount <small>(optional)</small>
              <input className={ui.input} value={form.discountLabel} maxLength={40} onChange={(e) => setForm({ ...form, discountLabel: e.target.value })} placeholder="20% off" />
            </label>
            <label className={ui.field}>
              Code <small>(optional)</small>
              <input className={ui.input} value={form.code} maxLength={30} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="MONSOON20" />
            </label>
          </div>
          <label className={ui.field}>
            Details and terms <small>(optional)</small>
            <textarea className={ui.textarea} value={form.description} maxLength={600} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Valid Monday to Thursday, minimum 2 nights." />
          </label>
          <label className={ui.field}>
            Ends on
            <input className={ui.input} type="date" min={inDays(0)} max={inDays(180)} value={form.endsOn} onChange={(e) => setForm({ ...form, endsOn: e.target.value })} />
          </label>
          {error && <p className={ui.error} role="alert">{error}</p>}
          <div className={ui.actions} style={{ justifyContent: 'flex-end' }}>
            <button type="button" className={ui.secondary} onClick={() => dialog.current?.close()}>
              Cancel
            </button>
            <button type="submit" className={ui.primary} disabled={saving || !form.title.trim()}>
              {saving ? 'Creating…' : 'Create offer'}
            </button>
          </div>
        </form>
      </dialog>
    </section>
  );
}

function PromoteRow({ post, offers, onChanged }: { post: PromoPost; offers: Offer[]; onChanged: () => void }) {
  const [days, setDays] = useState(7);
  const [cta, setCta] = useState(post.cta ?? 'enquire');
  const [offerId, setOfferId] = useState(post.offerId ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function promote() {
    setBusy(true);
    setError(null);
    const r = await apiFetch('/api/business/promotions', { method: 'POST', json: { postId: post.id, days, cta, offerId: offerId || null } });
    setBusy(false);
    if (r.ok) onChanged();
    else setError(r.data.message || 'Could not promote.');
  }
  async function stop() {
    setBusy(true);
    const r = await apiFetch(`/api/business/promotions/${post.id}`, { method: 'DELETE' });
    setBusy(false);
    if (r.ok) onChanged();
  }

  return (
    <li className={ui.row}>
      <div className={ui.rowHead}>
        <div style={{ display: 'flex', gap: 12, minWidth: 0 }}>
          {post.thumbnail?.type === 'image' && <img src={post.thumbnail.url} alt="" style={{ width: 56, height: 56, borderRadius: 10, objectFit: 'cover', flex: 'none' }} />}
          <div style={{ minWidth: 0 }}>
            <p className={ui.rowTitle}>{post.caption ? post.caption.slice(0, 80) : 'Untitled post'}</p>
            <div className={ui.meta}>
              <span>Posted {new Date(post.createdAt).toLocaleDateString()}</span>
              {post.promotedUntil && (
                <span className={`${ui.pill} ${ui.pillDone}`}>
                  Promoted until {new Date(post.promotedUntil).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
      {post.promotedUntil ? (
        <div className={ui.actions}>
          <span className={ui.muted}>Button: {CTA_LABEL[post.cta ?? 'enquire']}</span>
          <button type="button" className={ui.danger} disabled={busy} onClick={stop}>
            Stop promotion
          </button>
        </div>
      ) : (
        <div className={ui.fieldRow}>
          <label className={ui.field}>
            For
            <select className={ui.select} value={days} onChange={(e) => setDays(Number(e.target.value))}>
              {[3, 7, 14].map((d) => (
                <option key={d} value={d}>
                  {d} days
                </option>
              ))}
            </select>
          </label>
          <label className={ui.field}>
            Button
            <select className={ui.select} value={cta} onChange={(e) => setCta(e.target.value)}>
              {Object.entries(CTA_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          {offers.length > 0 && (
            <label className={ui.field}>
              Link an offer <small>(optional)</small>
              <select className={ui.select} value={offerId} onChange={(e) => setOfferId(e.target.value)}>
                <option value="">None</option>
                {offers.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.title}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className={ui.field} style={{ alignContent: 'end' }}>
            <button type="button" className={ui.primary} disabled={busy} onClick={promote}>
              {busy ? 'Starting…' : 'Promote'}
            </button>
          </div>
        </div>
      )}
      {error && <p className={ui.error} role="alert">{error}</p>}
    </li>
  );
}
