'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/lib/api-client';
import {
  DAYS, DAY_LABELS, OFFERINGS_FOR, PRICE_RANGE_LABELS, endsIn, formatHours, formatPrice, isOpenNow, whatsappLink, withUtm,
  type CtaKind, type OpeningHours,
} from '@/lib/business';
import Stars from './Stars';
import ReviewHighlights from '@/components/ai/ReviewHighlights';
import EnquiryDialog, { type EnquiryTarget } from './EnquiryDialog';
import ReviewDialog, { type MyReview } from './ReviewDialog';
import ReportDialog from './ReportDialog';
import styles from './business.module.css';

const LocationPicker = dynamic(() => import('@/components/forms/LocationPicker'), { ssr: false });

export interface PublicBusiness {
  businessType: 'agency' | 'hotel' | 'restaurant';
  businessName: string;
  verificationStatus: 'unverified' | 'pending' | 'verified' | 'rejected';
  phone: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  websiteUrl: string | null;
  bookingModel: 'direct' | 'redirect';
  description: string | null;
  priceRange: number | null;
  openingHours: OpeningHours;
  amenities: string[];
  destinations?: string[];
  whatsapp: string | null;
  photos: { url: string }[];
  rating: { average: number | null; count: number; distribution: number[] } | null;
  ranking: { rank: number; category: 'agency' | 'stay_food'; total: number } | null;
}

interface Offering { id: string; kind: string; title: string; description: string; priceFrom: number | null; priceTo: number | null; priceUnit: string | null; durationDays: number | null; photos: { url: string }[] }
interface Offer { id: string; title: string; description: string; discountLabel: string | null; code: string | null; offeringId: string | null; startsAt: string; endsAt: string }
interface Review {
  id: string; rating: number; text: string; photos: { url: string; type: 'image' }[]; visitedOn: string | null; isVerifiedVisit: boolean;
  reply: string | null; createdAt: string; edited: boolean; mine: boolean;
  author: { username: string; name: string; avatar: string | null } | null;
}

/** Sends an anonymous analytics event without delaying navigation. */
function track(username: string, type: string, detail?: string) {
  try {
    void fetch(`/api/users/${username}/events`, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type, detail }) });
  } catch {
    /* analytics must never break the page */
  }
}

export default function BusinessSections({ username, business: b, isMe, onChanged }: { username: string; business: PublicBusiness; isMe: boolean; onChanged?: () => void }) {
  const { user } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const [offerings, setOfferings] = useState<Offering[] | null>(null);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [reviews, setReviews] = useState<{ reviews: Review[]; mine: Review | null; nextCursor: string | null } | null>(null);
  const [reviewsKey, setReviewsKey] = useState(0);
  const [enquiry, setEnquiry] = useState<EnquiryTarget | null>(() => (params?.get('action') === 'enquire' ? {} : null));
  const [reviewOpen, setReviewOpen] = useState(false);
  const [report, setReport] = useState<{ type: 'review'; id: string; label: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      apiFetch<{ offerings: Offering[] }>(`/api/users/${username}/offerings`),
      apiFetch<{ offers: Offer[] }>(`/api/users/${username}/offers`),
    ]).then(([o, f]) => {
      if (cancelled) return;
      setOfferings(o.ok ? o.data.offerings : []);
      if (f.ok) setOffers(f.data.offers);
    });
    return () => {
      cancelled = true;
    };
  }, [username]);

  useEffect(() => {
    let cancelled = false;
    apiFetch<{ reviews: Review[]; mine: Review | null; nextCursor: string | null }>(`/api/users/${username}/reviews?limit=10`).then((r) => {
      if (!cancelled && r.ok) setReviews(r.data);
    });
    return () => {
      cancelled = true;
    };
  }, [username, reviewsKey, user?.id]);

  const requireLogin = (then: () => void) => (user ? then() : router.push('/'));
  const openNow = isOpenNow(b.openingHours);
  const todayKey = DAYS[(new Date().getDay() + 6) % 7];
  const website = b.websiteUrl && /^https?:\/\//i.test(b.websiteUrl) ? b.websiteUrl : null;
  const cfg = OFFERINGS_FOR[b.businessType];
  const hasPin = b.latitude !== null && b.longitude !== null;
  const canReview = !isMe && user?.role !== 'business';

  const cta = (kind: CtaKind) => track(username, 'cta_click', kind);

  async function loadMore() {
    if (!reviews?.nextCursor) return;
    const r = await apiFetch<{ reviews: Review[]; nextCursor: string | null }>(`/api/users/${username}/reviews?limit=10&cursor=${encodeURIComponent(reviews.nextCursor)}`);
    if (r.ok) setReviews({ ...reviews, reviews: [...reviews.reviews, ...r.data.reviews], nextCursor: r.data.nextCursor });
  }

  return (
    <>
      {/* Actions */}
      {!isMe && (
        <nav className={styles.ctaBar} aria-label={`Contact ${b.businessName}`}>
          <button type="button" className={`${styles.cta} ${styles.ctaPrimary}`} onClick={() => { cta('enquire'); requireLogin(() => setEnquiry({})); }}>
            ✉️ Enquire
          </button>
          {b.bookingModel === 'redirect' && website && (
            <a className={styles.cta} href={withUtm(website, 'profile_book')} target="_blank" rel="noreferrer nofollow" onClick={() => { cta('book'); track(username, 'website_click', 'book'); }}>
              🗓️ Book
            </a>
          )}
          <a className={styles.cta} href={`tel:${b.phone.replace(/[^+0-9]/g, '')}`} onClick={() => cta('call')}>
            📞 Call
          </a>
          {b.whatsapp && (
            <a className={styles.cta} href={whatsappLink(b.whatsapp, `Hi ${b.businessName}, I found you on Travora.`)} target="_blank" rel="noreferrer" onClick={() => cta('whatsapp')}>
              💬 WhatsApp
            </a>
          )}
          {hasPin && (
            <a className={styles.cta} href={`https://www.openstreetmap.org/directions?to=${b.latitude}%2C${b.longitude}`} target="_blank" rel="noreferrer" onClick={() => cta('directions')}>
              🧭 Directions
            </a>
          )}
          {website && (
            <a className={styles.cta} href={withUtm(website, 'profile')} target="_blank" rel="noreferrer nofollow" onClick={() => { cta('website'); track(username, 'website_click', 'profile'); }}>
              🌐 Website
            </a>
          )}
        </nav>
      )}

      {/* About */}
      <section className={styles.section} aria-label="About">
        <div className={styles.facts}>
          {b.rating && b.rating.count > 0 && (
            <span className={styles.fact}>
              <Stars value={b.rating.average ?? 0} size={13} /> {b.rating.average} · {b.rating.count} review{b.rating.count === 1 ? '' : 's'}
            </span>
          )}
          {b.ranking && (
            <Link href={`/businesses?category=${b.ranking.category}`} className={`${styles.fact} ${styles.rank}`}>
              🏆 #{b.ranking.rank} of {b.ranking.total} {b.ranking.category === 'agency' ? 'agencies' : 'stays & food'}
            </Link>
          )}
          {openNow !== null && <span className={`${styles.fact} ${openNow ? styles.open : styles.closed}`}>{openNow ? 'Open now' : 'Closed now'}</span>}
          {b.priceRange && <span className={styles.fact}>{PRICE_RANGE_LABELS[b.priceRange]}</span>}
        </div>
        {b.description && <p className={styles.text}>{b.description}</p>}
        {b.photos.length > 0 && (
          <div className={styles.photoStrip}>
            {b.photos.map((p, i) => (
              <img key={p.url} src={p.url} alt={`${b.businessName} photo ${i + 1}`} loading="lazy" />
            ))}
          </div>
        )}
        {b.businessType === 'agency' && (b.destinations?.length ?? 0) > 0 && (
          <div className={styles.facts} aria-label="Destinations">
            <span className={styles.fact}>Trips to:</span>
            {b.destinations!.map((d) => (
              <span key={d} className={styles.fact}>{d}</span>
            ))}
          </div>
        )}
        {b.amenities.length > 0 && (
          <div className={styles.facts} aria-label="Amenities">
            {b.amenities.map((a) => (
              <span key={a} className={styles.fact}>✓ {a}</span>
            ))}
          </div>
        )}
      </section>

      {/* Offers */}
      {offers.length > 0 && (
        <section className={styles.section} aria-labelledby="offers-h">
          <h2 id="offers-h" className={styles.sectionTitle}>Offers</h2>
          {offers.map((o) => (
            <div key={o.id} className={styles.offer}>
              <span className={styles.offerLabel}>{o.discountLabel ?? 'Offer'} · {endsIn(o.endsAt)}</span>
              <p className={styles.itemTitle}>{o.title}</p>
              {o.description && <p className={styles.itemText}>{o.description}</p>}
              {o.code && <span className={styles.muted}>Use code <span className={styles.code}>{o.code}</span></span>}
              {!isMe && (
                <button type="button" className={styles.linkBtn} onClick={() => { track(username, 'offer_view', 'enquire'); requireLogin(() => setEnquiry({ offerId: o.id, about: o.title })); }}>
                  Enquire about this offer →
                </button>
              )}
            </div>
          ))}
        </section>
      )}

      {/* Packages / rooms / menu */}
      {offerings && offerings.length > 0 && (
        <section className={styles.section} aria-labelledby="offerings-h">
          <h2 id="offerings-h" className={styles.sectionTitle}>{cfg.heading}</h2>
          <div className={styles.cards}>
            {offerings.map((o) => {
              const price = formatPrice(o.priceFrom, o.priceTo, o.priceUnit);
              return (
                <article key={o.id} className={`${styles.item} ${o.photos[0] ? '' : styles.itemNoImg}`}>
                  {o.photos[0] && <img src={o.photos[0].url} alt="" loading="lazy" />}
                  <div style={{ minWidth: 0, display: 'grid' }}>
                    <p className={styles.itemTitle}>{o.title}</p>
                    {price && <span className={styles.price}>{price}</span>}
                    {o.durationDays && <span className={styles.muted}>{o.durationDays} days</span>}
                    {o.description && <p className={styles.itemText}>{o.description}</p>}
                    {!isMe && (
                      <button type="button" className={styles.linkBtn} onClick={() => { track(username, 'offering_view', 'enquire'); requireLogin(() => setEnquiry({ offeringId: o.id, about: o.title })); }}>
                        Enquire →
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Hours + location */}
      <section className={styles.section} aria-label="Hours and location">
        {DAYS.some((d) => (b.openingHours[d] ?? []).length) && (
          <table className={styles.hours}>
            <caption className={styles.sectionTitle} style={{ textAlign: 'left', marginBottom: 6 }}>Opening hours</caption>
            <tbody>
              {DAYS.map((d) => (
                <tr key={d} className={d === todayKey ? styles.today : undefined}>
                  <td>{DAY_LABELS[d]}{d === todayKey ? ' (today)' : ''}</td>
                  <td>{formatHours(b.openingHours[d])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div>
          <h2 className={styles.sectionTitle}>Address</h2>
          <p className={styles.text}>{b.address}</p>
          <p className={styles.muted}>
            <a href={`tel:${b.phone.replace(/[^+0-9]/g, '')}`} style={{ color: 'var(--primary)', fontWeight: 700 }} onClick={() => cta('call')}>{b.phone}</a>
          </p>
        </div>
        {hasPin && <LocationPicker readOnly latitude={b.latitude} longitude={b.longitude} onPick={() => {}} label={`Map showing ${b.businessName}`} />}
      </section>

      {/* Reviews */}
      <section className={styles.section} aria-labelledby="reviews-h">
        <div className={styles.sectionHead}>
          <h2 id="reviews-h" className={styles.sectionTitle}>Reviews</h2>
          {canReview && (
            <button type="button" className={`${styles.cta} ${styles.ctaPrimary}`} onClick={() => requireLogin(() => setReviewOpen(true))}>
              {reviews?.mine ? 'Edit your review' : 'Write a review'}
            </button>
          )}
        </div>
        {b.rating && b.rating.count > 0 && (
          <div className={styles.ratingRow}>
            <div style={{ display: 'grid', gap: 4, justifyItems: 'start' }}>
              <span className={styles.bigRating}>{b.rating.average}</span>
              <Stars value={b.rating.average ?? 0} size={14} />
              <span className={styles.muted}>{b.rating.count} review{b.rating.count === 1 ? '' : 's'}</span>
            </div>
            <div className={styles.dist} aria-label="Rating distribution">
              {[5, 4, 3, 2, 1].map((n) => {
                const c = b.rating!.distribution[n - 1];
                return (
                  <div key={n} className={styles.distRow}>
                    <span>{n}</span>
                    <span className={styles.distTrack}><span className={styles.distFill} style={{ display: 'block', width: `${b.rating!.count ? (c / b.rating!.count) * 100 : 0}%` }} /></span>
                    <span style={{ textAlign: 'right' }}>{c}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
        <ReviewHighlights username={username} reviewCount={b.rating?.count ?? 0} />
        {!reviews ? (
          <p className={styles.muted}>Loading reviews…</p>
        ) : reviews.reviews.length === 0 ? (
          <p className={styles.muted}>No reviews yet{canReview ? '. Been here? Be the first to review.' : '.'}</p>
        ) : (
          <div>
            {reviews.reviews.map((r) => (
              <article key={r.id} className={styles.review}>
                <div className={styles.reviewHead}>
                  <div className={styles.reviewer}>
                    <span className={styles.avatar} aria-hidden="true">{r.author?.avatar ? <img src={r.author.avatar} alt="" /> : (r.author?.name ?? '?').charAt(0).toUpperCase()}</span>
                    <div style={{ minWidth: 0 }}>
                      {r.author ? <Link href={`/u/${r.author.username}`} style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{r.author.name}</Link> : <strong>Deleted account</strong>}
                      <div className={styles.muted}>
                        {new Date(r.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
                        {r.edited ? ' · edited' : ''}
                        {r.visitedOn ? ` · visited ${new Date(`${r.visitedOn}T00:00:00`).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}` : ''}
                      </div>
                    </div>
                  </div>
                  {user && !r.mine && (
                    <button type="button" className={styles.menuBtn} onClick={() => setReport({ type: 'review', id: r.id, label: 'this review' })} aria-label={`Report review by ${r.author?.name ?? 'user'}`}>
                      Report
                    </button>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                  <Stars value={r.rating} size={14} />
                  {r.isVerifiedVisit && <span className={styles.verified}>✓ Verified visit</span>}
                </div>
                <p className={styles.text}>{r.text}</p>
                {r.photos.length > 0 && (
                  <div className={styles.reviewPhotos}>
                    {r.photos.map((p, i) => <img key={p.url} src={p.url} alt={`Photo ${i + 1} from ${r.author?.name ?? 'reviewer'}`} loading="lazy" />)}
                  </div>
                )}
                {r.reply && (
                  <div className={styles.reply}>
                    <strong style={{ fontSize: 13 }}>Reply from {b.businessName}</strong>
                    <p className={styles.text} style={{ fontSize: 14 }}>{r.reply}</p>
                  </div>
                )}
              </article>
            ))}
            {reviews.nextCursor && (
              <button type="button" className={styles.linkBtn} onClick={loadMore}>Show more reviews</button>
            )}
          </div>
        )}
      </section>

      {enquiry && (
        <EnquiryDialog open onClose={() => setEnquiry(null)} username={username} businessName={b.businessName} businessType={b.businessType} target={enquiry} />
      )}
      {reviewOpen && (
        <ReviewDialog
          open
          onClose={() => setReviewOpen(false)}
          onSaved={() => { setReviewsKey((k) => k + 1); onChanged?.(); }}
          username={username}
          businessName={b.businessName}
          existing={reviews?.mine ? (reviews.mine as MyReview) : null}
        />
      )}
      <ReportDialog target={report} onClose={() => setReport(null)} />
    </>
  );
}
