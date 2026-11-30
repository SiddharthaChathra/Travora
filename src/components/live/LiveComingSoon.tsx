'use client';

import ui from '@/app/venture/ui.module.css';

/**
 * Live streaming isn't available yet: broadcasting needs a paid media server and delivery network
 * (docs/FREE_TIER.md). Until then this screen says so plainly and points creators to posting a
 * recorded replay, which uses the normal video upload.
 */
export default function LiveComingSoon({ onPostReplay }: { onPostReplay: () => void }) {
  return (
    <section aria-labelledby="live-soon-h" style={{ maxWidth: 640, margin: '0 auto', padding: '24px 16px 48px', display: 'grid', gap: 16 }}>
      <div className={ui.card}>
        <span style={{ justifySelf: 'start', fontSize: 12, fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase', padding: '4px 10px', borderRadius: 999, background: 'rgba(255, 179, 71, 0.18)', color: '#8a5300' }}>
          Coming soon
        </span>
        <h1 id="live-soon-h" className={ui.title}>Live streaming</h1>
        <p className={ui.text}>
          Going live isn’t available on Travora yet. Broadcasting to many viewers needs a streaming service we haven’t switched on, so for now there are no live streams to join or start.
        </p>
        <p className={ui.text}>
          In the meantime, record your moment and post it as a <strong>live replay</strong>: a normal video post (up to 50 MB) that your followers can watch any time.
        </p>
        <div className={ui.actions}>
          <button type="button" className={ui.primary} onClick={onPostReplay}>
            Post a live replay
          </button>
        </div>
      </div>
      <div className={ui.card}>
        <h2 className={ui.cardTitle}>Tips for a good replay</h2>
        <ul style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 6 }} className={ui.text}>
          <li>Hold your phone sideways for scenery, upright for talking to camera.</li>
          <li>Keep it short: one to three minutes fits under the 50 MB limit on most phones.</li>
          <li>Add the place in the location field so travellers can find it.</li>
        </ul>
      </div>
    </section>
  );
}
