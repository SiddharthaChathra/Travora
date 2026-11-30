'use client';

import { useId, useMemo, useRef, useState } from 'react';
import styles from './charts.module.css';

export interface Point {
  date: string; // YYYY-MM-DD
  value: number;
}

const W = 360;
const H = 170;
const PAD = { top: 10, right: 6, bottom: 22, left: 28 };
const fmtDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** Rounded-up axis max with 4 even ticks. */
function niceMax(v: number) {
  if (v <= 4) return 4;
  const step = Math.pow(10, Math.floor(Math.log10(v / 4)));
  const nice = [1, 2, 2.5, 5, 10].map((m) => m * step).find((s) => s * 4 >= v) ?? step * 10;
  return nice * 4;
}

/**
 * One series over days: 2px line + soft area, crosshair tooltip on hover/touch and
 * keyboard (arrow keys), and a table view.
 */
export default function TimeSeriesChart({ title, unit, data }: { title: string; unit: string; data: Point[] }) {
  const [active, setActive] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);
  const tableId = useId();
  const total = data.reduce((t, p) => t + p.value, 0);
  const max = niceMax(Math.max(0, ...data.map((p) => p.value)));

  const geo = useMemo(() => {
    const iw = W - PAD.left - PAD.right;
    const ih = H - PAD.top - PAD.bottom;
    const x = (i: number) => PAD.left + (data.length <= 1 ? iw / 2 : (i / (data.length - 1)) * iw);
    const y = (v: number) => PAD.top + ih - (v / max) * ih;
    const line = data.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join('');
    const area = data.length ? `${line}L${x(data.length - 1).toFixed(1)},${y(0)}L${x(0).toFixed(1)},${y(0)}Z` : '';
    const ticks = [0, 1, 2, 3, 4].map((k) => (max / 4) * k);
    const labelEvery = Math.max(1, Math.ceil(data.length / 4));
    return { x, y, line, area, ticks, labelEvery };
  }, [data, max]);

  function pick(clientX: number) {
    const svg = svgRef.current;
    if (!svg || !data.length) return;
    const r = svg.getBoundingClientRect();
    const sx = ((clientX - r.left) / r.width) * W;
    const iw = W - PAD.left - PAD.right;
    const i = Math.round(((sx - PAD.left) / iw) * (data.length - 1));
    setActive(Math.min(data.length - 1, Math.max(0, i)));
  }

  const a = active !== null ? data[active] : null;
  return (
    <figure className={styles.chart} style={{ margin: 0 }}>
      <figcaption className={styles.head}>
        <h3 className={styles.title}>{title}</h3>
        <span className={styles.total}>
          {total.toLocaleString()} {unit}
        </span>
      </figcaption>
      {total === 0 ? (
        <p className={styles.empty}>No {unit} in this period yet.</p>
      ) : (
        <div className={styles.svgWrap}>
          <svg
            ref={svgRef}
            className={styles.svg}
            viewBox={`0 0 ${W} ${H}`}
            role="img"
            aria-label={`${title}: ${total} ${unit} over ${data.length} days. Use arrow keys to read each day.`}
            tabIndex={0}
            onPointerMove={(e) => pick(e.clientX)}
            onPointerDown={(e) => pick(e.clientX)}
            onPointerLeave={() => setActive(null)}
            onBlur={() => setActive(null)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') setActive((i) => Math.min(data.length - 1, (i ?? -1) + 1));
              if (e.key === 'ArrowLeft') setActive((i) => Math.max(0, (i ?? data.length) - 1));
            }}
          >
            {geo.ticks.map((t) => (
              <g key={t}>
                <line className={styles.gridLine} x1={PAD.left} x2={W - PAD.right} y1={geo.y(t)} y2={geo.y(t)} />
                <text className={styles.axisText} x={PAD.left - 6} y={geo.y(t) + 4} textAnchor="end">
                  {t % 1 === 0 ? t : t.toFixed(1)}
                </text>
              </g>
            ))}
            {data.map((p, i) =>
              i % geo.labelEvery === 0 ? (
                <text key={p.date} className={styles.axisText} x={geo.x(i)} y={H - 6} textAnchor="middle">
                  {fmtDay(p.date)}
                </text>
              ) : null,
            )}
            <path className={styles.area} d={geo.area} />
            <path className={styles.line} d={geo.line} />
            {a && active !== null && (
              <>
                <line className={styles.cross} x1={geo.x(active)} x2={geo.x(active)} y1={PAD.top} y2={H - PAD.bottom} />
                <circle className={styles.dot} cx={geo.x(active)} cy={geo.y(a.value)} r={5} />
              </>
            )}
          </svg>
          {a && active !== null && (
            <div className={styles.tooltip} style={{ left: `${(geo.x(active) / W) * 100}%`, top: `${(geo.y(a.value) / H) * 100}%` }} role="status">
              {a.value.toLocaleString()} {unit}
              <span>{fmtDay(a.date)}</span>
            </div>
          )}
        </div>
      )}
      {total > 0 && (
        <button type="button" className={styles.tableToggle} aria-expanded={showTable} aria-controls={tableId} onClick={() => setShowTable((s) => !s)}>
          {showTable ? 'Hide table' : 'Show as table'}
        </button>
      )}
      {showTable && (
        <table className={styles.table} id={tableId}>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">{unit[0].toUpperCase() + unit.slice(1)}</th>
            </tr>
          </thead>
          <tbody>
            {data.map((p) => (
              <tr key={p.date}>
                <td>{fmtDay(p.date)}</td>
                <td>{p.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </figure>
  );
}
