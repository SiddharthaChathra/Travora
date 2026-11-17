'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import AccountBadge from '@/components/account/AccountBadge';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/lib/api-client';
import type { AccountKind } from '@/lib/account-types';
import styles from './profile.module.css';

const LocationPicker = dynamic(() => import('@/components/forms/LocationPicker'), { ssr: false });

interface Profile {
  id: string;
  username: string;
  fullName: string;
  avatarUrl: string | null;
  bio: string | null;
  websiteUrl: string | null;
  role: 'traveller' | 'business';
  travellerType: 'normal' | 'vlogger' | null;
  isPrivate: boolean;
  isVerified: boolean;
  joinedAt: string;
  counts: { posts: number; followers: number; following: number };
  isMe: boolean;
  followStatus: 'none' | 'pending' | 'accepted';
  followsYou: boolean;
  canViewContent: boolean;
  mutualFollowers: { sample: string[]; total: number };
  business: null | {
    businessType: 'agency' | 'hotel' | 'restaurant';
    businessName: string;
    verificationStatus: 'unverified' | 'pending' | 'verified' | 'rejected';
    phone: string;
    address: string;
    latitude: number | null;
    longitude: number | null;
    websiteUrl: string | null;
    bookingModel: 'direct' | 'redirect';
  };
}

interface Post {
  id: string;
  kind: 'post' | 'reel' | 'vlog';
  caption: string;
  location: string;
  media: { url: string; type: 'image' | 'video' }[];
  likes: number;
  commentsCount: number;
  createdAt: string;
}

type Kind = 'post' | 'reel' | 'vlog';
const TABS: [Kind, string][] = [
  ['post', 'Posts'],
  ['reel', 'Reels'],
  ['vlog', 'Vlogs'],
];

const compact = (n: number) => new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(n);
const kindOf = (p: Profile): AccountKind => (p.business ? p.business.businessType : (p.travellerType ?? 'normal'));
const safeUrl = (u: string | null) => (u && /^https?:\/\//i.test(u) ? u : null);

export default function ProfileView({ username }: { username: string }) {
  const { user } = useAuth();
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState<{ status: number; text: string } | null>(null);
  const [tab, setTab] = useState<Kind>('post');
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [locked, setLocked] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);
  const [open, setOpen] = useState<Post | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [reloadKey, setReloadKey] = useState(0);

  // Reload when the signed-in account changes (relationship and privacy depend on it).
  useEffect(() => {
    let cancelled = false;
    apiFetch<{ profile: Profile }>(`/api/users/${encodeURIComponent(username)}`).then((r) => {
      if (cancelled) return;
      if (r.ok) {
        setProfile(r.data.profile);
        setError(null);
      } else {
        setError({ status: r.status, text: r.data.message || 'Could not load this profile.' });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [username, user?.id, reloadKey]);

  const canView = profile?.canViewContent ?? false;
  useEffect(() => {
    if (!profile) return;
    let cancelled = false;
    apiFetch<{ posts: Post[]; locked: boolean }>(`/api/users/${encodeURIComponent(username)}/posts?kind=${tab}&limit=30`).then((r) => {
      if (cancelled) return;
      setPosts(r.ok ? r.data.posts : []);
      setLocked(r.ok ? r.data.locked : false);
    });
    return () => {
      cancelled = true;
    };
  }, [username, tab, canView, profile]);

  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  async function toggleFollow() {
    if (!profile) return;
    if (!user) {
      router.push('/');
      return;
    }
    setFollowBusy(true);
    const following = profile.followStatus !== 'none';
    const r = await apiFetch<{ status: 'none' | 'pending' | 'accepted' }>(`/api/follows/${profile.username}`, { method: following ? 'DELETE' : 'POST' });
    setFollowBusy(false);
    if (r.ok) setReloadKey((k) => k + 1);
  }

  if (error) {
    return (
      <main className={styles.page}>
        <div className={styles.empty}>
          <h1>{error.status === 404 ? 'This account doesn’t exist' : 'Something went wrong'}</h1>
          <p>{error.status === 404 ? 'The link may be broken, or the account may have been removed.' : error.text}</p>
          <Link href="/" className={styles.primaryBtn}>
            Back to Travora
          </Link>
        </div>
      </main>
    );
  }
  if (!profile) {
    return (
      <main className={styles.page} aria-busy="true">
        <div className={styles.skeletonHeader} />
        <div className={styles.skeletonGrid} />
      </main>
    );
  }

  const kind = kindOf(profile);
  const b = profile.business;
  const website = safeUrl(profile.websiteUrl ?? b?.websiteUrl ?? null);
  const followLabel = profile.followStatus === 'accepted' ? 'Following' : profile.followStatus === 'pending' ? 'Requested' : profile.followsYou ? 'Follow back' : 'Follow';
  const hasPin = b && b.latitude !== null && b.longitude !== null;

  return (
    <main className={styles.page}>
      <nav className={styles.topBar}>
        <button type="button" className={styles.iconBtn} onClick={() => (history.length > 1 ? router.back() : router.push('/'))} aria-label="Back">
          ‹
        </button>
        <span className={styles.topName}>@{profile.username}</span>
        <button
          type="button"
          className={styles.iconBtn}
          aria-label="Share profile"
          onClick={async () => {
            const url = window.location.href;
            try {
              if (navigator.share) await navigator.share({ title: `@${profile.username} on Travora`, url });
              else await navigator.clipboard.writeText(url);
            } catch {
              /* share sheet dismissed */
            }
          }}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
            <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
            <polyline points="16 6 12 2 8 6" />
            <line x1="12" y1="2" x2="12" y2="15" />
          </svg>
        </button>
      </nav>

      <section className={styles.header} aria-labelledby="profile-name">
        <div className={styles.identity}>
          <div className={styles.avatar}>
            {profile.avatarUrl ? <img src={profile.avatarUrl} alt="" /> : <span aria-hidden="true">{profile.fullName.charAt(0).toUpperCase()}</span>}
          </div>
          <div className={styles.stats}>
            <div>
              <strong>{compact(profile.counts.posts)}</strong>
              <span>posts</span>
            </div>
            <div>
              <strong>{compact(profile.counts.followers)}</strong>
              <span>followers</span>
            </div>
            <div>
              <strong>{compact(profile.counts.following)}</strong>
              <span>following</span>
            </div>
          </div>
        </div>

        <div className={styles.about}>
          <h1 id="profile-name" className={styles.name}>
            {b?.businessName ?? profile.fullName}
          </h1>
          <div className={styles.badges}>
            <AccountBadge kind={kind} size="sm" verification={b?.verificationStatus} />
            {profile.isPrivate && <span className={styles.chip}>Private</span>}
            {profile.followsYou && <span className={styles.chip}>Follows you</span>}
          </div>
          {profile.bio && <p className={styles.bio}>{profile.bio}</p>}
          {website && (
            <a href={website} target="_blank" rel="noreferrer nofollow" className={styles.link}>
              {website.replace(/^https?:\/\//, '').replace(/\/$/, '')}
            </a>
          )}
          {profile.mutualFollowers.total > 0 && (
            <p className={styles.mutual}>
              Followed by {profile.mutualFollowers.sample.map((n) => `@${n}`).join(', ')}
              {profile.mutualFollowers.total > profile.mutualFollowers.sample.length &&
                ` and ${profile.mutualFollowers.total - profile.mutualFollowers.sample.length} other${profile.mutualFollowers.total - profile.mutualFollowers.sample.length === 1 ? '' : 's'} you follow`}
            </p>
          )}
        </div>

        <div className={styles.actions}>
          {profile.isMe ? (
            <>
              <Link href="/settings/profile" className={styles.secondaryBtn}>
                Edit profile
              </Link>
              <Link href="/settings/account-type" className={styles.secondaryBtn}>
                Account type
              </Link>
            </>
          ) : (
            <>
              <button
                type="button"
                className={profile.followStatus === 'none' ? styles.primaryBtn : styles.secondaryBtn}
                onClick={toggleFollow}
                disabled={followBusy}
                aria-pressed={profile.followStatus !== 'none'}
              >
                {followBusy ? '…' : user ? followLabel : 'Log in to follow'}
              </button>
              {user && (
                <Link href={`/?tab=messages&to=${profile.username}`} className={styles.secondaryBtn}>
                  {b?.bookingModel === 'direct' ? 'Send enquiry' : 'Message'}
                </Link>
              )}
            </>
          )}
        </div>
      </section>

      {b && (
        <section className={styles.business} aria-label="Business details">
          <dl>
            <div>
              <dt>Address</dt>
              <dd>{b.address}</dd>
            </div>
            <div>
              <dt>Contact</dt>
              <dd>
                <a href={`tel:${b.phone.replace(/[^+0-9]/g, '')}`}>{b.phone}</a>
              </dd>
            </div>
          </dl>
          {hasPin && (
            <>
              <LocationPicker readOnly latitude={b.latitude} longitude={b.longitude} onPick={() => {}} label={`Map showing ${b.businessName}`} />
              <div className={styles.businessLinks}>
                <a href={`https://www.openstreetmap.org/directions?to=${b.latitude}%2C${b.longitude}`} target="_blank" rel="noreferrer">
                  Get directions ↗
                </a>
                {b.bookingModel === 'redirect' && website && (
                  <a href={website} target="_blank" rel="noreferrer nofollow">
                    Book on their website ↗
                  </a>
                )}
              </div>
            </>
          )}
        </section>
      )}

      <div className={styles.tabs} role="tablist" aria-label="Content">
        {TABS.map(([value, label]) => (
          <button key={value} type="button" role="tab" aria-selected={tab === value} className={`${styles.tab} ${tab === value ? styles.tabOn : ''}`} onClick={() => setTab(value)}>
            {label}
          </button>
        ))}
      </div>

      {locked ? (
        <div className={styles.locked}>
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <rect x="4" y="11" width="16" height="10" rx="2" />
            <path d="M8 11V7a4 4 0 0 1 8 0v4" />
          </svg>
          <h2>This account is private</h2>
          <p>{profile.followStatus === 'pending' ? 'Your follow request is waiting for approval.' : 'Follow to see their photos, reels and vlogs.'}</p>
        </div>
      ) : posts === null ? (
        <div className={styles.skeletonGrid} />
      ) : posts.length === 0 ? (
        <p className={styles.none}>{profile.isMe ? 'You haven’t shared anything here yet.' : 'Nothing shared here yet.'}</p>
      ) : (
        <ul className={styles.grid}>
          {posts.map((p) => {
            const m = p.media[0];
            return (
              <li key={p.id}>
                <button type="button" className={styles.tile} onClick={() => setOpen(p)} aria-label={p.caption ? `Open post: ${p.caption.slice(0, 60)}` : 'Open post'}>
                  {m?.type === 'video' ? <video src={m.url} muted playsInline preload="metadata" /> : m ? <img src={m.url} alt="" loading="lazy" /> : null}
                  {(p.media.length > 1 || m?.type === 'video') && <span className={styles.tileMark} aria-hidden="true">{m?.type === 'video' ? '▶' : '❐'}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <dialog ref={dialogRef} className={styles.viewer} onClose={() => setOpen(null)} aria-label="Post">
        {open && (
          <div className={styles.viewerBody}>
            <div className={styles.viewerMedia}>
              {open.media.map((m) =>
                m.type === 'video' ? <video key={m.url} src={m.url} controls playsInline /> : <img key={m.url} src={m.url} alt="" />,
              )}
            </div>
            <div className={styles.viewerText}>
              {open.location && <p className={styles.viewerLocation}>📍 {open.location}</p>}
              {open.caption && <p>{open.caption}</p>}
              <p className={styles.viewerMeta}>
                {compact(open.likes)} likes · {compact(open.commentsCount)} comments · {new Date(open.createdAt).toLocaleDateString()}
              </p>
            </div>
            <button type="button" className={styles.close} onClick={() => setOpen(null)} aria-label="Close">
              ×
            </button>
          </div>
        )}
      </dialog>
    </main>
  );
}
