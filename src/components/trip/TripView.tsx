'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { apiFetch } from '@/lib/api-client';
import { BASIS_LABEL, formatMoney } from '@/lib/trip/budget';
import { KIND_LABEL, type CatalogPlace } from '@/lib/trip/catalog';
import { shortDate, type ClientTrip } from '@/lib/trip/client';
import type { EditOp } from '@/lib/trip/edits';
import { formatDuration, haversineKm, MODE_LABEL } from '@/lib/trip/geo';
import { COST_BASES, type CostBasis, type PlanItem, type TripPlan } from '@/lib/trip/schema';
import { useDialog } from '@/components/business/useDialog';
import ui from '@/app/venture/ui.module.css';
import BudgetCard from './BudgetCard';
import DayView, { type DayTools } from './DayView';
import s from './trip.module.css';

type Dialog =
  | { kind: 'pick'; day: number; replace?: PlanItem }
  | { kind: 'edit'; day: number; item: PlanItem }
  | { kind: 'custom'; day: number }
  | { kind: 'regen'; day: number }
  | { kind: 'remove'; day: number; item: PlanItem }
  | { kind: 'delete' }
  | null;

function Overview({ plan, title, travellers }: { plan: TripPlan; title: string; travellers: number }) {
  const b = plan.budget;
  return (
    <header className={s.hero}>
      <h1 className={s.h1}>{title}</h1>
      <div className={s.facts}>
        <span>
          {shortDate(plan.days[0].date)} – {shortDate(plan.days[plan.days.length - 1].date)} · {plan.days.length} day{plan.days.length > 1 ? 's' : ''}
        </span>
        <span>{travellers} traveller{travellers > 1 ? 's' : ''}</span>
        <span>From {plan.origin.label.split(',')[0]} to {plan.stops.map((x) => x.label.split(',')[0]).join(', ')}</span>
      </div>
      <div className={s.totalRow}>
        <span className={s.total}>{formatMoney(b.total, b.currency)}</span>
        <span className={b.status === 'over' ? s.badgeOver : s.badgeOk}>{b.status === 'over' ? 'Over budget' : 'Within budget'}</span>
        <span className={s.badgeInfo}>Estimate</span>
      </div>
      {plan.summary && <p className={s.reason}>{plan.summary}</p>}
    </header>
  );
}

function Notes({ plan }: { plan: TripPlan }) {
  const serious = plan.warnings.filter((w) => w.severity !== 'info' && w.day === undefined);
  const info = [...plan.notices, ...plan.warnings.filter((w) => w.severity === 'info' && w.day === undefined).map((w) => w.message), ...plan.assumptions.map((a) => `Assumption: ${a}`)];
  if (!serious.length && !info.length) return null;
  return (
    <section aria-label="Notes on this plan" className={s.notes}>
      {serious.map((w, i) => (
        <div key={i} className={`${s.note} ${s.noteWarn}`} role="note">
          {w.message}
        </div>
      ))}
      {info.length > 0 && (
        <details className={s.details}>
          <summary>Notes on this plan ({info.length})</summary>
          <ul className={s.notes}>
            {info.map((n, i) => (
              <li key={i} className={s.note}>
                {n}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function StaysAndJourneys({ plan }: { plan: TripPlan }) {
  const currency = plan.budget.currency;
  return (
    <section className={s.hero} aria-labelledby="getting-h">
      <h2 id="getting-h" className={s.legend}>Stays and journeys</h2>
      <ul className={s.notes}>
        {plan.stays.map((st) => (
          <li key={st.stopIndex} className={s.note} style={{ display: 'grid', gap: 4 }}>
            <strong>
              🛏️ {st.title} · {st.nights} night{st.nights > 1 ? 's' : ''} in {plan.stops[st.stopIndex].label.split(',')[0]}
            </strong>
            {st.place?.travora ? (
              <span className={s.itemMeta}>
                <span className={`${s.tag} ${s.tagTravora}`}>On Travora · verified{st.place.travora.rating !== null ? ` · ★ ${st.place.travora.rating} (${st.place.travora.reviewCount})` : ''}</span>
                <Link href={`/u/${st.place.travora.username}`}>View profile and enquire</Link>
              </span>
            ) : st.place ? (
              <span className={s.hint}>Listed on {st.place.source.provider === 'openstreetmap' ? 'OpenStreetMap' : st.place.source.provider}; not a Travora business.</span>
            ) : (
              <span className={s.hint}>A suggestion of where to stay, not a specific place.</span>
            )}
            {st.cost && (
              <span className={s.hint}>
                {formatMoney(st.cost.amount, currency)} {BASIS_LABEL[st.cost.basis]} · {st.cost.source === 'travora' ? 'Travora listing price' : 'estimate'}
              </span>
            )}
            {st.note && <span className={s.hint}>{st.note}</span>}
          </li>
        ))}
        {plan.intercity.map((j, i) => (
          <li key={i} className={s.note} style={{ display: 'grid', gap: 4 }}>
            <strong>
              🧭 Day {j.day}: {j.fromLabel} → {j.toLabel}
            </strong>
            <span className={s.hint}>
              {MODE_LABEL[j.leg.mode]} · about {Math.round(j.leg.distanceKm)} km · {formatDuration(j.leg.durationMin)} ·{' '}
              {j.leg.source === 'estimate' ? 'estimate' : 'road route'}
              {j.leg.mode === 'train' || j.leg.mode === 'flight' ? '. Check current schedules; none are invented here.' : ''}
            </span>
            {j.suggestion && <span className={s.hint}>{j.suggestion}</span>}
            {j.cost && (
              <span className={s.hint}>
                {formatMoney(j.cost.amount, currency)} {BASIS_LABEL[j.cost.basis]} · estimate
              </span>
            )}
            {j.links.length > 0 && (
              <span className={s.links}>
                {j.links.map((l) => (
                  <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer nofollow">
                    {l.label} <span aria-hidden="true">↗</span>
                  </a>
                ))}
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function PickDialog({ open, title, places, from, onPick, onClose }: { open: boolean; title: string; places: CatalogPlace[]; from: { lat: number; lon: number } | null; onPick: (p: CatalogPlace) => void; onClose: () => void }) {
  const ref = useDialog(open);
  const [q, setQ] = useState('');
  const shown = places
    .filter((p) => !q || p.name.toLowerCase().includes(q.toLowerCase()))
    .map((p) => ({ p, d: from ? haversineKm(from, p) : p.distanceKm }))
    .sort((a, b) => Number(!!b.p.travora) - Number(!!a.p.travora) || a.d - b.d)
    .slice(0, 60);
  return (
    <dialog ref={ref} className={ui.dialog} onClose={onClose} aria-labelledby="pick-h">
      <div className={ui.dialogBody}>
        <h2 id="pick-h" className={ui.dialogTitle}>{title}</h2>
        <input className={ui.input} placeholder="Search these places" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search places" />
        {shown.length === 0 ? (
          <p className={s.hint}>No other places were found for this destination.</p>
        ) : (
          <ul className={s.pickList}>
            {shown.map(({ p, d }) => (
              <li key={p.catalogId}>
                <button type="button" className={s.pick} onClick={() => onPick(p)}>
                  <strong>{p.name}</strong>
                  <span>
                    {p.travora ? `On Travora · verified${p.travora.rating !== null ? ` · ★ ${p.travora.rating}` : ''} · ` : `${KIND_LABEL[p.kind]} · `}
                    {d.toFixed(1)} km away{p.openingHours ? ' · hours listed' : ''}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className={ui.actions}>
          <button type="button" className={ui.secondary} onClick={onClose}>Cancel</button>
        </div>
      </div>
    </dialog>
  );
}

function ItemForm({ open, title, initial, withTitle, onSubmit, onClose, busy }: {
  open: boolean;
  title: string;
  initial: { title?: string; start: string; durationMin: number; cost: number | null; basis: CostBasis };
  withTitle: boolean;
  onSubmit: (v: { title: string; start: string; durationMin: number; cost: { amount: number; basis: CostBasis } | null }) => void;
  onClose: () => void;
  busy: boolean;
}) {
  const ref = useDialog(open);
  const [v, setV] = useState({ title: initial.title ?? '', start: initial.start, duration: String(initial.durationMin), cost: initial.cost === null ? '' : String(initial.cost), basis: initial.basis });
  const [err, setErr] = useState('');
  return (
    <dialog ref={ref} className={ui.dialog} onClose={onClose} aria-labelledby="item-h">
      <form
        className={ui.dialogBody}
        onSubmit={(e) => {
          e.preventDefault();
          const duration = Number(v.duration);
          if (withTitle && v.title.trim().length < 1) return setErr('Add a title.');
          if (!Number.isInteger(duration) || duration < 10 || duration > 600) return setErr('Duration must be 10 to 600 minutes.');
          const cost = v.cost.trim() === '' ? null : Number(v.cost);
          if (cost !== null && (!Number.isFinite(cost) || cost < 0)) return setErr('Enter a cost of 0 or more, or leave it empty.');
          onSubmit({ title: v.title.trim(), start: v.start, durationMin: duration, cost: cost === null || cost === 0 ? null : { amount: cost, basis: v.basis } });
        }}
      >
        <h2 id="item-h" className={ui.dialogTitle}>{title}</h2>
        {withTitle && (
          <label className={ui.field}>
            What
            <input className={ui.input} value={v.title} maxLength={120} onChange={(e) => setV({ ...v, title: e.target.value })} />
          </label>
        )}
        <div className={s.row2}>
          <label className={ui.field}>
            Start
            <input type="time" className={ui.input} value={v.start} onChange={(e) => setV({ ...v, start: e.target.value })} required />
          </label>
          <label className={ui.field}>
            Minutes
            <input type="number" inputMode="numeric" className={ui.input} min={10} max={600} value={v.duration} onChange={(e) => setV({ ...v, duration: e.target.value })} />
          </label>
        </div>
        <div className={s.row2}>
          <label className={ui.field}>
            Your cost (optional)
            <input type="number" inputMode="numeric" min={0} className={ui.input} value={v.cost} onChange={(e) => setV({ ...v, cost: e.target.value })} />
          </label>
          <label className={ui.field}>
            Counted
            <select className={ui.input} value={v.basis} onChange={(e) => setV({ ...v, basis: e.target.value as CostBasis })}>
              {COST_BASES.map((b) => (
                <option key={b} value={b}>{BASIS_LABEL[b]}</option>
              ))}
            </select>
          </label>
        </div>
        <p className={s.hint}>Later items move automatically to allow for travel time.</p>
        {err && <p className={s.fieldError} role="alert">{err}</p>}
        <div className={ui.actions}>
          <button type="submit" className={ui.primary} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
          <button type="button" className={ui.secondary} onClick={onClose}>Cancel</button>
        </div>
      </form>
    </dialog>
  );
}

function Confirm({ open, title, body, action, danger, busy, onConfirm, onClose, children }: { open: boolean; title: string; body: string; action: string; danger?: boolean; busy: boolean; onConfirm: () => void; onClose: () => void; children?: React.ReactNode }) {
  const ref = useDialog(open);
  return (
    <dialog ref={ref} className={ui.dialog} onClose={onClose} aria-labelledby="confirm-h">
      <div className={ui.dialogBody}>
        <h2 id="confirm-h" className={ui.dialogTitle}>{title}</h2>
        <p className={s.reason}>{body}</p>
        {children}
        <div className={ui.actions}>
          <button type="button" className={danger ? ui.danger : ui.primary} onClick={onConfirm} disabled={busy}>{busy ? 'Working…' : action}</button>
          <button type="button" className={ui.secondary} onClick={onClose} disabled={busy}>Cancel</button>
        </div>
      </div>
    </dialog>
  );
}

/** A saved trip. Owners get editing, regeneration, sharing and deletion; shared viewers read only. */
export default function TripView({ trip: initial, shared }: { trip: ClientTrip | { title: string; plan: TripPlan; travellers: number }; shared?: boolean }) {
  const router = useRouter();
  const [trip, setTrip] = useState(initial);
  const owner = !shared && 'id' in trip;
  const own = owner ? (trip as ClientTrip) : null;
  const plan = trip.plan;
  const [dayNumber, setDayNumber] = useState(1);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [regen, setRegen] = useState({ instruction: '', keepEdited: true });
  const [copied, setCopied] = useState(false);

  const day = plan.days.find((d) => d.dayNumber === dayNumber) ?? plan.days[0];
  const travellers = own ? own.request.adults + own.request.children : (trip as { travellers: number }).travellers;
  const used = useMemo(() => new Set(plan.days.flatMap((d) => d.items.map((i) => i.place?.catalogId).filter(Boolean))), [plan]);

  async function send(path: string, method: string, json: unknown, after?: () => void) {
    if (!own) return;
    setBusy(true);
    setError('');
    const r = await apiFetch<{ trip: ClientTrip }>(path, { method, json });
    setBusy(false);
    if (r.ok) {
      setTrip(r.data.trip);
      setDialog(null);
      after?.();
      return;
    }
    if (r.status === 409) setError('This trip changed in another tab. Reload the page to see the latest version.');
    else setError(r.data.message ?? 'That didn’t work. Please try again.');
    setDialog(null);
  }
  const edit = (op: EditOp) => send(`/api/trips/${own!.id}`, 'PATCH', { version: own!.version, edit: op });

  const tools: DayTools | undefined = own
    ? {
        busy,
        move: (item, dir) => {
          const list = day.items;
          const at = list.indexOf(item) + dir;
          edit({ op: 'move', day: day.dayNumber, itemId: item.id, toIndex: Math.max(0, at) });
        },
        remove: (item) => setDialog({ kind: 'remove', day: day.dayNumber, item }),
        replace: (item) => setDialog({ kind: 'pick', day: day.dayNumber, replace: item }),
        edit: (item) => setDialog({ kind: 'edit', day: day.dayNumber, item }),
      }
    : undefined;

  const stopPlaces = own ? own.catalog.filter((p) => p.stopIndex === day.stopIndex && p.kind !== 'agency' && !used.has(p.catalogId)) : [];
  const dayWarnings = plan.warnings.filter((w) => w.day === day.dayNumber);
  const shareUrl = own?.shareToken ? `${typeof window !== 'undefined' ? window.location.origin : ''}/trips/shared/${own.shareToken}` : '';

  return (
    <main className={s.shell}>
      <Link href={shared ? '/' : '/trips'} className={s.back}>‹ {shared ? 'Travora' : 'Your trips'}</Link>
      <Overview plan={plan} title={trip.title} travellers={travellers} />
      {error && (
        <div className={`${s.note} ${s.noteWarn}`} role="alert">
          {error}
        </div>
      )}
      <Notes plan={plan} />

      <nav aria-label="Days" className={s.dayTabs}>
        {plan.days.map((d) => (
          <button key={d.dayNumber} type="button" className={`${s.dayTab} ${d.dayNumber === day.dayNumber ? s.dayTabOn : ''}`} aria-current={d.dayNumber === day.dayNumber ? 'true' : undefined} onClick={() => setDayNumber(d.dayNumber)}>
            <strong>Day {d.dayNumber}</strong>
            <span>{shortDate(d.date)}</span>
          </button>
        ))}
      </nav>

      <DayView day={day} currency={plan.budget.currency} warnings={dayWarnings} tools={tools} />
      {own && (
        <div className={ui.actions}>
          <button type="button" className={ui.secondary} disabled={busy} onClick={() => setDialog({ kind: 'pick', day: day.dayNumber })}>+ Add a place</button>
          <button type="button" className={ui.secondary} disabled={busy} onClick={() => setDialog({ kind: 'custom', day: day.dayNumber })}>+ Add your own</button>
          <button type="button" className={ui.secondary} disabled={busy} onClick={() => setDialog({ kind: 'regen', day: day.dayNumber })}>↻ Re-plan this day</button>
        </div>
      )}

      <StaysAndJourneys plan={plan} />
      {(plan.agencies?.length ?? 0) > 0 && (
        <section className={s.hero} aria-labelledby="agencies-h">
          <h2 id="agencies-h" className={s.legend}>Travel agencies on Travora for this trip</h2>
          <p className={s.hint}>Verified agencies near your destinations or that say they run trips there. Ask them about packages; nothing is booked for you.</p>
          <ul className={s.notes}>
            {plan.agencies!.map((a) => (
              <li key={a.catalogId} className={s.note} style={{ display: 'grid', gap: 4 }}>
                <strong>{a.name}</strong>
                <span className={s.itemMeta}>
                  <span className={`${s.tag} ${s.tagTravora}`}>
                    On Travora · verified{a.travora?.rating !== null && a.travora?.rating !== undefined ? ` · ★ ${a.travora.rating} (${a.travora.reviewCount})` : ' · no reviews yet'}
                  </span>
                  {a.travora && <Link href={`/u/${a.travora.username}`}>View packages and enquire</Link>}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <BudgetCard plan={plan} />

      {plan.tips.length > 0 && (
        <section className={s.hero} aria-labelledby="tips-h">
          <h2 id="tips-h" className={s.legend}>Tips</h2>
          <ul className={s.notes}>
            {plan.tips.map((t, i) => (
              <li key={i} className={s.note}>{t}</li>
            ))}
          </ul>
        </section>
      )}

      {own && (
        <section className={s.hero} aria-labelledby="share-h">
          <h2 id="share-h" className={s.legend}>Sharing</h2>
          {own.visibility === 'link' ? (
            <>
              <p className={s.hint}>Anyone with this link can see the plan (not your notes or home address). It isn’t listed or searchable anywhere.</p>
              <div className={s.chosen}>
                <span>{shareUrl}</span>
                <button
                  type="button"
                  className={ui.ghost}
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(shareUrl);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    } catch {
                      setError('Couldn’t copy. Select the link and copy it.');
                    }
                  }}
                >
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
              <button type="button" className={ui.secondary} disabled={busy} onClick={() => send(`/api/trips/${own.id}`, 'PATCH', { version: own.version, visibility: 'private' })}>
                Stop sharing (the link stops working)
              </button>
            </>
          ) : (
            <>
              <p className={s.hint}>This trip is private. Only you can see it.</p>
              <button type="button" className={ui.secondary} disabled={busy} onClick={() => send(`/api/trips/${own.id}`, 'PATCH', { version: own.version, visibility: 'link' })}>
                Create a share link
              </button>
            </>
          )}
          <div className={ui.actions}>
            <Link href="/trip-planner" className={ui.secondary}>Plan another trip</Link>
            <button type="button" className={ui.danger} onClick={() => setDialog({ kind: 'delete' })}>Delete trip</button>
          </div>
        </section>
      )}

      <footer>
        <ul className={s.attribution}>
          {plan.attribution.map((a) => (
            <li key={a}>{a}</li>
          ))}
          <li>Plans are a starting point. Opening hours, prices and conditions change; confirm before you go.</li>
        </ul>
      </footer>

      {own && dialog?.kind === 'pick' && (
        <PickDialog
          open
          title={dialog.replace ? `Replace “${dialog.replace.title}”` : `Add a place to day ${dialog.day}`}
          places={stopPlaces}
          from={dialog.replace?.place ?? plan.stops[day.stopIndex]}
          onClose={() => setDialog(null)}
          onPick={(p) =>
            dialog.replace
              ? edit({ op: 'replace', day: dialog.day, itemId: dialog.replace.id, catalogId: p.catalogId })
              : edit({ op: 'addPlace', day: dialog.day, catalogId: p.catalogId, durationMin: p.kind === 'food' ? 60 : 90 })
          }
        />
      )}
      {own && dialog?.kind === 'edit' && (
        <ItemForm
          open
          busy={busy}
          title={`Edit “${dialog.item.title}”`}
          withTitle={false}
          initial={{ start: dialog.item.start, durationMin: dialog.item.durationMin, cost: dialog.item.cost?.amount ?? null, basis: dialog.item.cost?.basis ?? 'per_person' }}
          onClose={() => setDialog(null)}
          onSubmit={(v) => edit({ op: 'update', day: dialog.day, itemId: dialog.item.id, start: v.start, durationMin: v.durationMin, cost: v.cost })}
        />
      )}
      {own && dialog?.kind === 'custom' && (
        <ItemForm
          open
          busy={busy}
          title={`Add to day ${dialog.day}`}
          withTitle
          initial={{ start: '16:00', durationMin: 60, cost: null, basis: 'per_group' }}
          onClose={() => setDialog(null)}
          onSubmit={(v) => edit({ op: 'addCustom', day: dialog.day, title: v.title, start: v.start, durationMin: v.durationMin, cost: v.cost })}
        />
      )}
      {own && dialog?.kind === 'remove' && (
        <Confirm open busy={busy} title="Remove this item?" body={`“${dialog.item.title}” will be removed from day ${dialog.day} and the budget recalculated.`} action="Remove" danger onClose={() => setDialog(null)} onConfirm={() => edit({ op: 'remove', day: dialog.day, itemId: dialog.item.id })} />
      )}
      {own && dialog?.kind === 'regen' && (
        <Confirm
          open
          busy={busy}
          title={`Re-plan day ${dialog.day}?`}
          body="The AI plans this day again from the same real places. Other days stay exactly as they are."
          action={busy ? 'Planning…' : 'Re-plan day'}
          onClose={() => setDialog(null)}
          onConfirm={() => send(`/api/trips/${own.id}/days/${dialog.day}`, 'POST', { version: own.version, instruction: regen.instruction, keepEdited: regen.keepEdited }, () => setRegen({ instruction: '', keepEdited: true }))}
        >
          <label className={ui.field}>
            What should change? (optional)
            <textarea className={ui.textarea} maxLength={300} value={regen.instruction} onChange={(e) => setRegen({ ...regen, instruction: e.target.value })} placeholder="e.g. slower morning, more food stops" />
          </label>
          <label className={s.check}>
            <input type="checkbox" checked={regen.keepEdited} onChange={(e) => setRegen({ ...regen, keepEdited: e.target.checked })} />
            Keep the items I added or edited on this day
          </label>
        </Confirm>
      )}
      {own && dialog?.kind === 'delete' && (
        <Confirm
          open
          busy={busy}
          title="Delete this trip?"
          body="The plan and any share link are deleted for good. This can’t be undone."
          action="Delete trip"
          danger
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            setBusy(true);
            const r = await apiFetch(`/api/trips/${own.id}`, { method: 'DELETE' });
            setBusy(false);
            if (r.ok) router.push('/trips');
            else {
              setDialog(null);
              setError(r.data.message ?? 'Couldn’t delete the trip.');
            }
          }}
        />
      )}
    </main>
  );
}
