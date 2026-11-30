'use client';

import { useState } from 'react';
import TimeSeriesChart from '@/components/charts/TimeSeriesChart';
import BarList from '@/components/charts/BarList';
import { Change, Stat, useAnalytics } from '@/components/business/analytics-ui';
import InsightsCard from '@/components/ai/InsightsCard';
import { GENDER_LABEL, MIN_GROUP_SIZE, type Gender } from '@/lib/demographics';
import ui from '../ui.module.css';

const CTA_LABEL: Record<string, string> = { enquire: 'Enquire', book: 'Book', call: 'Call', whatsapp: 'WhatsApp', directions: 'Directions', website: 'Website' };
const monthLabel = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString(undefined, { month: 'short', timeZone: 'UTC' });

export default function AnalyticsPage() {
  const [days, setDays] = useState(30);
  const { data, error } = useAnalytics(days);

  return (
    <div className={ui.page}>
      <div className={ui.pageHead}>
        <div>
          <h1 className={ui.title}>Analytics</h1>
          <p className={ui.subtitle}>Counted anonymously: we know how many people, not who. Your own visits don’t count.</p>
        </div>
        <div className={ui.tabs} role="tablist" aria-label="Period">
          {[7, 30, 90].map((d) => (
            <button key={d} type="button" role="tab" aria-selected={days === d} className={`${ui.tab} ${days === d ? ui.tabOn : ''}`} onClick={() => setDays(d)}>
              {d} days
            </button>
          ))}
        </div>
      </div>
      {error && <p className={ui.error} role="alert">{error}</p>}
      {!data ? (
        <p className={ui.muted}>Loading…</p>
      ) : (
        <>
          <div className={ui.stats}>
            <Stat label="Profile views" value={data.totals.profileViews} note={<Change value={data.totals.profileViewsChange} />} />
            <Stat label="Reach" value={data.totals.reach} note={<Change value={data.totals.reachChange} />} />
            <Stat label="Impressions" value={data.totals.impressions} note={<span className={ui.statNote}>profile views + promoted posts</span>} />
            <Stat label="Followers" value={data.totals.followers} note={<span className={ui.statNote}>+{data.totals.newFollowers} this period</span>} />
            <Stat label="Button clicks" value={data.totals.ctaClicks} />
            <Stat label="Enquiries" value={data.totals.enquiries} note={data.totals.repliedShare !== null ? <span className={ui.statNote}>{data.totals.repliedShare}% replied</span> : undefined} />
            <Stat
              label="Typical reply time"
              value={data.totals.medianReplyHours === null ? '—' : data.totals.medianReplyHours < 1 ? '<1 h' : `${Math.round(data.totals.medianReplyHours)} h`}
              note={<span className={ui.statNote}>median</span>}
            />
            <Stat label="Visits to your website" value={data.totals.websiteClicks} note={<span className={ui.statNote}>tagged utm_source=travora</span>} />
          </div>

          <InsightsCard days={days as 7 | 30 | 90} />

          <div className={ui.grid2}>
            <section className={ui.card}>
              <TimeSeriesChart title="Profile views per day" unit="views" data={data.series.profileViews} />
            </section>
            <section className={ui.card}>
              <TimeSeriesChart title="New followers per day" unit="followers" data={data.series.newFollowers} />
            </section>
            <section className={ui.card}>
              <TimeSeriesChart title="Enquiries per day" unit="enquiries" data={data.series.enquiries} />
            </section>
            <section className={ui.card}>
              <BarList
                title="Button clicks"
                unit="clicks"
                bars={Object.keys(CTA_LABEL).map((k) => ({ label: CTA_LABEL[k], value: data.ctaByKind[k] ?? 0 }))}
                emptyText="No button clicks yet. They appear when travellers tap Call, WhatsApp, Directions and so on."
              />
            </section>
            <section className={ui.card}>
              <BarList
                title="Reviews per month"
                unit="reviews"
                bars={data.reviewTrend.map((m) => ({ label: monthLabel(m.month), value: m.count, note: m.average !== null ? `avg ${m.average}★` : undefined }))}
              />
            </section>
            <AudienceCard audience={data.audience} />
          </div>

          <section className={ui.card}>
            <div className={ui.cardHead}>
              <h2 className={ui.cardTitle}>Your recent posts</h2>
            </div>
            {data.posts.length === 0 ? (
              <p className={ui.muted}>No posts yet.</p>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, minWidth: 520 }}>
                  <thead>
                    <tr style={{ textAlign: 'left', color: 'var(--text-muted)', fontSize: 12 }}>
                      <th scope="col" style={{ padding: 8 }}>Post</th>
                      <th scope="col" style={{ padding: 8, textAlign: 'right' }}>Likes</th>
                      <th scope="col" style={{ padding: 8, textAlign: 'right' }}>Comments</th>
                      <th scope="col" style={{ padding: 8, textAlign: 'right' }}>Saves</th>
                      <th scope="col" style={{ padding: 8, textAlign: 'right' }}>Promo impressions</th>
                      <th scope="col" style={{ padding: 8, textAlign: 'right' }}>Engagement</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.posts.map((p) => (
                      <tr key={p.id} style={{ borderTop: '1px solid var(--card-border)' }}>
                        <td style={{ padding: 8, maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {p.promoted && <span className={`${ui.pill} ${ui.pillDone}`} style={{ marginRight: 6 }}>Promoted</span>}
                          {p.caption || new Date(p.created_at).toLocaleDateString()}
                        </td>
                        <td style={{ padding: 8, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{p.likes}</td>
                        <td style={{ padding: 8, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{p.comments}</td>
                        <td style={{ padding: 8, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{p.saves}</td>
                        <td style={{ padding: 8, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{p.impressions ?? '—'}</td>
                        <td style={{ padding: 8, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{p.engagementRate === null ? '—' : `${p.engagementRate}%`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className={ui.muted}>Engagement = (likes + comments + saves) ÷ promoted impressions. It’s only shown for promoted posts, where impressions are counted.</p>
          </section>

          <section className={ui.card}>
            <h2 className={ui.cardTitle}>Appearances in AI trip plans</h2>
            <p className={ui.text}>
              {data.totals.aiPlanAppearances > 0
                ? `${data.totals.aiPlanAppearances} trip plans suggested your business in this period.`
                : 'No trip plans included your business in this period. The AI trip planner suggests verified businesses near a traveller’s destination; a complete profile with a map pin, hours and prices helps.'}
            </p>
          </section>
        </>
      )}
    </div>
  );
}

type Breakdown = { known: number; unknown: number; enough: boolean; items: { label: string; count: number; share: number }[] };
type Audience = { countries: Breakdown; ageBands: Breakdown; genders: Breakdown };

/** Who visits / follows: country, age band and gender, as anonymous shares. */
function AudienceCard({ audience }: { audience: { viewers: Audience; followers: Audience } }) {
  const [who, setWho] = useState<'viewers' | 'followers'>('viewers');
  const a = audience[who];
  const bars = (b: Breakdown, label: (l: string) => string = (l) => l) => b.items.map((i) => ({ label: label(i.label), value: i.count, note: `${i.share}%` }));
  const notYet = (b: Breakdown) =>
    b.known === 0 ? 'Nobody has shared this yet.' : `Shown once at least ${MIN_GROUP_SIZE} people have shared it (${b.known} so far).`;
  return (
    <section className={ui.card} style={{ gridColumn: '1 / -1' }} aria-labelledby="audience-title">
      <div className={ui.cardHead}>
        <h2 id="audience-title" className={ui.cardTitle}>Audience</h2>
        <div className={ui.tabs} role="tablist" aria-label="Audience">
          {(['viewers', 'followers'] as const).map((w) => (
            <button key={w} type="button" role="tab" aria-selected={who === w} className={`${ui.tab} ${who === w ? ui.tabOn : ''}`} onClick={() => setWho(w)}>
              {w === 'viewers' ? 'Visitors' : 'New followers'}
            </button>
          ))}
        </div>
      </div>
      <p className={ui.muted}>
        Anonymous totals from travellers who chose to share these details. Travora never shows you who they are, and hides any breakdown with fewer than {MIN_GROUP_SIZE} people.
      </p>
      <div className={ui.grid2} style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
        <BarList title="Age" unit="people" bars={bars(a.ageBands)} emptyText={notYet(a.ageBands)} />
        <BarList title="Gender" unit="people" bars={bars(a.genders, (g) => GENDER_LABEL[g as Gender] ?? g)} emptyText={notYet(a.genders)} />
        <BarList title="Country" unit="people" bars={bars(a.countries)} emptyText={notYet(a.countries)} />
      </div>
    </section>
  );
}
