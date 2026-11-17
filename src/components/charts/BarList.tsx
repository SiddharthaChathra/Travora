'use client';

import styles from './charts.module.css';

export interface Bar {
  label: string;
  value: number;
  /** Shown after the value, e.g. "avg 4.3★". */
  note?: string;
}

/**
 * Horizontal bars for a handful of categories (button clicks by type, countries, months).
 * Labels and values are always printed, so no hover is needed to read it, and it reads
 * correctly in a screen reader as a list.
 */
export default function BarList({ title, bars, unit, emptyText }: { title: string; bars: Bar[]; unit: string; emptyText?: string }) {
  const max = Math.max(1, ...bars.map((b) => b.value));
  const total = bars.reduce((t, b) => t + b.value, 0);
  return (
    <figure className={styles.chart} style={{ margin: 0 }}>
      <figcaption className={styles.head}>
        <h3 className={styles.title}>{title}</h3>
        <span className={styles.total}>
          {total.toLocaleString()} {unit}
        </span>
      </figcaption>
      {total === 0 ? (
        <p className={styles.empty}>{emptyText ?? `No ${unit} yet.`}</p>
      ) : (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 10 }}>
          {bars.map((b) => (
            <li key={b.label} style={{ display: 'grid', gridTemplateColumns: 'minmax(84px, 34%) 1fr auto', alignItems: 'center', gap: 10, fontSize: 13 }}>
              <span style={{ color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{b.label}</span>
              <svg viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true" style={{ width: '100%', height: 12 }}>
                <rect className={b.value ? styles.bar : styles.barDim} x={0} y={0} height={10} width={Math.max(b.value ? 1.5 : 0, (b.value / max) * 100)} rx={2} />
              </svg>
              <span style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: 'var(--text-primary)', minWidth: 28, textAlign: 'right' }}>
                {b.value.toLocaleString()}
                {b.note && <span style={{ fontWeight: 500, color: 'var(--text-muted)', marginLeft: 6 }}>{b.note}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </figure>
  );
}
