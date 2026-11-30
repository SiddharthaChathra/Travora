'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api-client';
import FollowButton from '@/components/shared/FollowButton';

export interface SidePanelPerson {
  username: string;
  name: string;
  avatar: string;
  bio: string;
}

interface ApiVlog {
  id: string;
  user: { username: string; avatar: string | null } | null;
  caption: string;
  location: string;
  media?: { url: string; type: 'image' | 'video' }[];
  likes: number;
}

const isUrl = (s: string) => /^(https?:)?\/\//.test(s) || s.startsWith('/');

function Avatar({ src, name }: { src: string | null; name: string }) {
  if (src && isUrl(src)) return <img src={src} alt="" style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} />;
  return (
    <span
      aria-hidden="true"
      style={{ width: '100%', height: '100%', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--primary)', color: '#ffffff', fontWeight: 800, fontSize: 13 }}
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

/**
 * The home feed's side panel, from real data only: suggested accounts from the server (follow is
 * a real follow) and the newest vlogs creators have posted. Sections with nothing to show are left
 * out rather than filled with sample content.
 */
export default function HomeSidePanel({
  people,
  following,
  onToggleFollow,
  onSeeAll,
}: {
  people: SidePanelPerson[];
  following: Set<string>;
  onToggleFollow: (username: string) => void;
  onSeeAll: () => void;
}) {
  const [vlogs, setVlogs] = useState<ApiVlog[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiFetch<{ feed: ApiVlog[] }>('/api/feed?kind=vlog&limit=6').then((r) => {
      if (!cancelled) setVlogs(r.ok ? r.data.feed : []);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <>
      {people.length > 0 && (
        <>
          <div className="instagram-suggested-header">
            <span>Suggested for you</span>
            <button type="button" style={{ background: 'none', border: 'none', color: 'var(--text-primary)', fontWeight: 700, cursor: 'pointer' }} onClick={onSeeAll}>
              See all
            </button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {people.slice(0, 3).map((p) => (
              <div key={p.username} className="instagram-suggested-user-row">
                <Link href={`/u/${p.username}`} style={{ position: 'relative', width: 32, height: 32, display: 'block' }} aria-label={`@${p.username}`}>
                  <Avatar src={p.avatar} name={p.name || p.username} />
                </Link>
                <div className="instagram-suggested-user-info">
                  <Link href={`/u/${p.username}`} className="instagram-suggested-username" style={{ color: 'inherit', textDecoration: 'none' }}>
                    {p.username}
                  </Link>
                  <span className="instagram-suggested-relationship">{p.bio}</span>
                </div>
                <FollowButton isFollowing={following.has(p.username)} onToggle={() => onToggleFollow(p.username)} />
              </div>
            ))}
          </div>
        </>
      )}

      {vlogs && vlogs.length > 0 && (
        <>
          <div className="vlogs-section-header">
            <span className="vlogs-section-title">Latest travel vlogs</span>
          </div>
          <div className="vlogs-scroll-container">
            {vlogs.map((v) => {
              const media = v.media?.[0];
              const username = v.user?.username ?? 'creator';
              return (
                <div key={v.id} className="vlog-feed-card">
                  <div className="vlog-card-header">
                    <div className="vlog-user-info">
                      <span className="vlog-avatar">
                        <Avatar src={v.user?.avatar ?? null} name={username} />
                      </span>
                      <div className="vlog-user-details">
                        <Link href={`/u/${username}`} className="vlog-username" style={{ color: 'inherit', textDecoration: 'none' }}>
                          {username}
                        </Link>
                        {v.location && <span className="vlog-location">{v.location}</span>}
                      </div>
                    </div>
                  </div>
                  <Link href={`/u/${username}`} className="vlog-media-container" aria-label={`Watch on @${username}'s profile`}>
                    {media?.type === 'video' ? (
                      <video src={media.url} muted playsInline preload="metadata" className="vlog-img" />
                    ) : media ? (
                      <img src={media.url} alt="" className="vlog-img" />
                    ) : null}
                  </Link>
                  <div className="vlog-caption-section">
                    {v.caption && <p className="vlog-title-text">{v.caption}</p>}
                    <div className="vlog-metrics-row">
                      <span className="vlog-views">
                        {v.likes} like{v.likes === 1 ? '' : 's'}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}
