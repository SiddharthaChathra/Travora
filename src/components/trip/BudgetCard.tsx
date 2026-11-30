'use client';

import { BASIS_LABEL, formatMoney } from '@/lib/trip/budget';
import type { CostCategory, TripPlan } from '@/lib/trip/schema';
import s from './trip.module.css';

const CATEGORY_LABEL: Record<CostCategory, string> = {
  stay: 'Stay',
  intercity: 'Getting there and between places',
  local_transport: 'Local transport',
  food: 'Food',
  activities: 'Tickets and activities',
  other: 'Other',
};

/** The deterministic budget (src/lib/trip/budget.ts), shown with what's sourced vs estimated. */
export default function BudgetCard({ plan }: { plan: TripPlan }) {
  const b = plan.budget;
  const money = (n: number) => formatMoney(n, b.currency);
  const sourcedShare = b.subtotal ? Math.round((b.sourced / b.subtotal) * 100) : 0;
  const lines = [
    ...plan.stays.flatMap((x) => (x.cost ? [x.cost] : [])),
    ...plan.intercity.flatMap((x) => (x.cost ? [x.cost] : [])),
    ...plan.extras,
  ];
  return (
    <section className={s.hero} aria-labelledby="budget-h">
      <h2 id="budget-h" className={s.legend}>Budget</h2>
      <div className={s.totalRow}>
        <span className={s.total}>{money(b.total)}</span>
        <span className={b.status === 'over' ? s.badgeOver : s.badgeOk}>
          {b.status === 'over' ? `${money(b.difference)} over your ${money(b.budget)}` : `${money(-b.difference)} under your ${money(b.budget)}`}
        </span>
      </div>
      <p className={s.hint}>
        {money(b.perPerson)} per person · {money(b.perDay)} per day · {b.travellers} traveller{b.travellers > 1 ? 's' : ''}, {b.rooms} room{b.rooms > 1 ? 's' : ''}
        {b.vehicles > 1 ? `, ${b.vehicles} vehicles` : ''}
      </p>

      <div>
        <div className={s.bar} role="img" aria-label={`${sourcedShare}% of the subtotal comes from Travora listings or your own costs; the rest is estimated.`}>
          <span className={s.barSourced} style={{ width: `${sourcedShare}%` }} />
          <span className={s.barEstimate} style={{ width: `${100 - sourcedShare}%` }} />
        </div>
        <div className={s.legend2}>
          <span><i className={`${s.swatch} ${s.barSourced}`} />Listed or yours: {money(b.sourced)}</span>
          <span><i className={`${s.swatch} ${s.barEstimate}`} />Estimated: {money(b.estimated)}</span>
        </div>
      </div>

      <table className={s.budgetTable}>
        <caption className={s.hint} style={{ textAlign: 'left' }}>By category</caption>
        <tbody>
          {(Object.keys(CATEGORY_LABEL) as CostCategory[])
            .filter((c) => b.byCategory[c] > 0)
            .map((c) => (
              <tr key={c}>
                <th scope="row">{CATEGORY_LABEL[c]}</th>
                <td>{money(b.byCategory[c])}</td>
              </tr>
            ))}
          <tr>
            <th scope="row">Buffer for surprises ({Math.round(b.contingencyRate * 100)}%)</th>
            <td>{money(b.contingency)}</td>
          </tr>
        </tbody>
        <tfoot>
          <tr>
            <td>Estimated total</td>
            <td>{money(b.total)}</td>
          </tr>
        </tfoot>
      </table>

      {lines.length > 0 && (
        <details className={s.details}>
          <summary>How these numbers were worked out</summary>
          <ul className={s.notes}>
            {lines.map((l, i) => (
              <li key={i} className={s.note}>
                <span>
                  <strong>{l.label}</strong>: {money(l.amount)} {BASIS_LABEL[l.basis]}
                  {l.quantity !== 1 ? ` × ${l.quantity}` : ''} · {l.source === 'travora' ? 'Travora listing price' : l.source === 'user' ? 'your number' : 'AI estimate'}
                  {l.note ? `. ${l.note}` : ''}
                </span>
              </li>
            ))}
            <li className={s.note}>Tickets and meals in the day plans are included per item. Children are counted as full travellers.</li>
          </ul>
        </details>
      )}

      {b.savings.length > 0 && (
        <div>
          <h3 className={s.itemTitle}>Ways to bring it down</h3>
          <ul className={s.notes}>
            {b.savings.map((x) => (
              <li key={x.label} className={s.note}>
                {x.label}: about {money(x.amount)} less
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className={s.hint}>Prices aren’t guaranteed. Confirm fares, tickets and room rates before you book.</p>
    </section>
  );
}
