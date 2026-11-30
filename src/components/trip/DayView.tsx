'use client';

import Link from 'next/link';
import { BASIS_LABEL, formatMoney } from '@/lib/trip/budget';
import { HOURS_LABEL, KIND_ICON, longDate, SOURCE_NAME } from '@/lib/trip/client';
import { formatDuration, MODE_LABEL } from '@/lib/trip/geo';
import { hhmmToMin, minToHhmm } from '@/lib/trip/opening-hours';
import type { Currency, PlanDay, PlanItem, PlanWarning } from '@/lib/trip/schema';
import s from './trip.module.css';

const LEG_ICON = { walk: '🚶', drive: '🚗', transit: '🚌', train: '🚆', flight: '✈️' } as const;

export interface DayTools {
  busy: boolean;
  move: (item: PlanItem, dir: -1 | 1) => void;
  remove: (item: PlanItem) => void;
  replace: (item: PlanItem) => void;
  edit: (item: PlanItem) => void;
}

function CostTag({ item, currency }: { item: PlanItem; currency: Currency }) {
  if (!item.cost) return null;
  const c = item.cost;
  const label = c.source === 'travora' ? 'Travora price' : c.source === 'user' ? 'your cost' : 'estimate';
  return (
    <span className={`${s.tag} ${c.source === 'travora' ? s.tagTravora : ''}`}>
      {formatMoney(c.amount, currency)} {BASIS_LABEL[c.basis]} · {label}
    </span>
  );
}

function PlaceLinks({ item }: { item: PlanItem }) {
  const p = item.place;
  if (!p) return null;
  const links: { href: string; label: string; internal?: boolean }[] = [];
  if (p.travora) links.push({ href: `/u/${p.travora.username}`, label: 'Travora profile', internal: true });
  if (p.website) links.push({ href: p.website, label: 'Official website' });
  if (p.wikipedia) links.push({ href: p.wikipedia, label: 'Wikipedia' });
  if (p.source.url && p.source.provider === 'openstreetmap') links.push({ href: p.source.url, label: 'OpenStreetMap' });
  links.push({ href: `https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lon}#map=17/${p.lat}/${p.lon}`, label: 'Map' });
  return (
    <div className={s.links}>
      {links.map((l) =>
        l.internal ? (
          <Link key={l.label} href={l.href}>{l.label}</Link>
        ) : (
          <a key={l.label} href={l.href} target="_blank" rel="noopener noreferrer nofollow">
            {l.label} <span aria-hidden="true">↗</span>
          </a>
        ),
      )}
    </div>
  );
}

export default function DayView({ day, currency, warnings, tools }: { day: PlanDay; currency: Currency; warnings: PlanWarning[]; tools?: DayTools }) {
  const editable = day.items.filter((i) => i.kind !== 'transfer');
  return (
    <section className={s.hero} aria-labelledby={`day-${day.dayNumber}`}>
      <div className={s.dayHead}>
        <div>
          <h2 id={`day-${day.dayNumber}`} className={s.legend}>
            Day {day.dayNumber} · {longDate(day.date)}
          </h2>
          {day.theme && <p className={s.hint}>{day.theme}</p>}
        </div>
        {day.weather ? (
          <span className={s.weather} title={`Forecast from ${SOURCE_NAME[day.weather.source.provider]}`}>
            {day.weather.summary} · {day.weather.minC}–{day.weather.maxC}°C{day.weather.precipitationMm > 0 ? ` · ${day.weather.precipitationMm} mm rain` : ''}
          </span>
        ) : (
          <span className={s.weather}>No forecast yet</span>
        )}
      </div>

      {warnings.length > 0 && (
        <ul className={s.notes}>
          {warnings.map((w, i) => (
            <li key={i} className={`${s.note} ${w.severity === 'warn' ? s.noteWarn : ''}`}>
              {w.message}
            </li>
          ))}
        </ul>
      )}

      {day.items.length === 0 ? (
        <p className={s.hint}>Nothing planned for this day yet.</p>
      ) : (
        <ol className={s.timeline}>
          {day.items.map((item) => {
            const end = minToHhmm(hhmmToMin(item.start) + item.durationMin);
            const idx = editable.indexOf(item);
            return (
              <li key={item.id}>
                {item.travelFromPrev && (
                  <div className={s.leg}>
                    <span aria-hidden="true">{LEG_ICON[item.travelFromPrev.mode]}</span>
                    <span>
                      {MODE_LABEL[item.travelFromPrev.mode]} {formatDuration(item.travelFromPrev.durationMin)} · {item.travelFromPrev.distanceKm} km
                      {item.travelFromPrev.source === 'estimate' ? ' · estimate' : ' · road route'}
                    </span>
                  </div>
                )}
                <div className={s.item}>
                  <div className={s.time}>
                    {item.start}
                    <small>to {end}</small>
                  </div>
                  <div className={`${s.itemBody} ${item.kind === 'transfer' ? s.itemTransfer : ''}`}>
                    <h3 className={s.itemTitle}>
                      <span aria-hidden="true">{KIND_ICON[item.kind]} </span>
                      {item.title}
                    </h3>
                    <div className={s.itemMeta}>
                      <span>{formatDuration(item.durationMin)}</span>
                      {item.place?.travora && (
                        <span className={`${s.tag} ${s.tagTravora}`}>
                          On Travora · verified
                          {item.place.travora.rating !== null ? ` · ★ ${item.place.travora.rating} (${item.place.travora.reviewCount})` : ' · no reviews yet'}
                        </span>
                      )}
                      {item.place && !item.place.travora && <span className={s.tag}>{item.place.category}</span>}
                      {!item.place && item.kind === 'free' && !item.edited && <span className={s.tag}>Suggestion · not a verified place</span>}
                      {item.hoursCheck !== 'n/a' && (
                        <span className={`${s.tag} ${item.hoursCheck === 'open' ? s.tagOk : s.tagWarn}`}>{HOURS_LABEL[item.hoursCheck]}</span>
                      )}
                      {item.edited && <span className={s.tag}>Edited by you</span>}
                      <CostTag item={item} currency={currency} />
                    </div>
                    {item.reason && <p className={s.reason}>{item.reason}</p>}
                    {item.place?.openingHours && <p className={s.hint}>Listed hours: {item.place.openingHours}</p>}
                    <PlaceLinks item={item} />
                    {tools && item.kind !== 'transfer' && (
                      <div className={s.itemTools}>
                        <button type="button" className={s.tool} disabled={tools.busy || idx <= 0} onClick={() => tools.move(item, -1)} aria-label={`Move ${item.title} earlier`}>↑</button>
                        <button type="button" className={s.tool} disabled={tools.busy || idx >= editable.length - 1} onClick={() => tools.move(item, 1)} aria-label={`Move ${item.title} later`}>↓</button>
                        <button type="button" className={s.tool} disabled={tools.busy} onClick={() => tools.edit(item)}>Edit</button>
                        {item.place && <button type="button" className={s.tool} disabled={tools.busy} onClick={() => tools.replace(item)}>Replace</button>}
                        <button type="button" className={s.tool} disabled={tools.busy} onClick={() => tools.remove(item)}>Remove</button>
                      </div>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
