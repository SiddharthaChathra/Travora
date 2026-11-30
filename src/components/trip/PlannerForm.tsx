'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { z } from 'zod';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/lib/api-client';
import {
  addDays,
  CURRENCIES,
  daysBetween,
  DIETS,
  GROUP_TYPES,
  INTERESTS,
  MAX_STOPS,
  PACES,
  STAY_STYLES,
  todayIso,
  TRAVEL_MODES,
  tripRequestSchema,
  type PlaceInput,
  type TripRequestInput,
} from '@/lib/trip/schema';
import ui from '@/app/venture/ui.module.css';
import PlaceSearch from './PlaceSearch';
import s from './trip.module.css';

const DRAFT_KEY = 'travora.tripDraft.v1';

type Stop = { place: PlaceInput | null; nights: string };
interface Draft {
  origin: PlaceInput | null;
  stops: Stop[];
  startDate: string;
  endDate: string;
  adults: number;
  children: number;
  groupType: (typeof GROUP_TYPES)[number];
  flexibleDates: boolean;
  budget: string;
  currency: (typeof CURRENCIES)[number];
  stayBudget: string;
  foodBudget: string;
  transportBudget: string;
  travelMode: (typeof TRAVEL_MODES)[number];
  allowFlights: boolean;
  roomOccupancy: number;
  stayStyle: (typeof STAY_STYLES)[number];
  interests: (typeof INTERESTS)[number][];
  pace: (typeof PACES)[number];
  diet: (typeof DIETS)[number][];
  stepFree: boolean;
  mustVisit: string;
  notes: string;
}

const fresh = (): Draft => ({
  origin: null,
  stops: [{ place: null, nights: '' }],
  startDate: addDays(todayIso(), 14),
  endDate: addDays(todayIso(), 16),
  adults: 2,
  children: 0,
  groupType: 'friends',
  flexibleDates: false,
  budget: '',
  currency: 'INR',
  stayBudget: '',
  foodBudget: '',
  transportBudget: '',
  travelMode: 'mixed',
  allowFlights: false,
  roomOccupancy: 2,
  stayStyle: 'any',
  interests: [],
  pace: 'balanced',
  diet: [],
  stepFree: false,
  mustVisit: '',
  notes: '',
});

const num = (v: string) => (v.trim() === '' ? undefined : Number(v));

function toRequest(d: Draft): TripRequestInput {
  return {
    origin: d.origin ?? (undefined as never),
    stops: d.stops.map((x) => ({ ...(x.place ?? { label: '', lat: 0, lon: 0 }), nights: num(x.nights) })),
    startDate: d.startDate,
    endDate: d.endDate,
    adults: d.adults,
    children: d.children,
    groupType: d.groupType,
    flexibleDates: d.flexibleDates,
    budget: { amount: Number(d.budget) || 0, currency: d.currency, stay: num(d.stayBudget), food: num(d.foodBudget), transport: num(d.transportBudget) },
    travelMode: d.travelMode,
    allowFlights: d.allowFlights,
    roomOccupancy: d.roomOccupancy,
    stayStyle: d.stayStyle,
    interests: d.interests,
    pace: d.pace,
    diet: d.diet,
    stepFree: d.stepFree,
    mustVisit: d.mustVisit.split(/[,\n]/).map((m) => m.trim()).filter((m) => m.length >= 2).slice(0, 5),
    notes: d.notes,
  };
}

const STEPS = [
  { label: 'When & who', fields: ['startDate', 'endDate', 'adults', 'children', 'groupType'] },
  { label: 'Budget', fields: ['budget', 'travelMode', 'roomOccupancy'] },
  { label: 'Where', fields: ['origin', 'stops'] },
  { label: 'Your style', fields: ['interests', 'pace', 'diet', 'mustVisit', 'notes', 'stayStyle'] },
] as const;

const LABEL: Record<string, string> = {
  beaches: 'Beaches', mountains: 'Mountains', trekking: 'Trekking', heritage: 'Heritage', nature: 'Nature', wildlife: 'Wildlife', food: 'Food',
  shopping: 'Shopping', nightlife: 'Nightlife', adventure: 'Adventure', culture: 'Culture', spiritual: 'Spiritual',
  vegetarian: 'Vegetarian', vegan: 'Vegan', jain: 'Jain', halal: 'Halal', gluten_free: 'Gluten-free', no_alcohol: 'No alcohol',
  public: 'Buses, trains & metro', own_car: 'My own car', taxi: 'Taxi or hired car', mixed: 'A mix',
  relaxed: 'Relaxed', balanced: 'Balanced', packed: 'Packed',
  budget: 'Budget', mid: 'Mid-range', premium: 'Premium', any: 'No preference',
  solo: 'Solo', couple: 'Couple', family: 'Family', friends: 'Friends',
};

function Counter({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  return (
    <div className={ui.field}>
      <span id={`${label}-l`}>{label}</span>
      <div className={s.counter} role="group" aria-labelledby={`${label}-l`}>
        <button type="button" onClick={() => onChange(value - 1)} disabled={value <= min} aria-label={`Fewer ${label.toLowerCase()}`}>−</button>
        <output aria-live="polite">{value}</output>
        <button type="button" onClick={() => onChange(value + 1)} disabled={value >= max} aria-label={`More ${label.toLowerCase()}`}>+</button>
      </div>
    </div>
  );
}

function Chips<T extends string>({ options, value, onToggle, label }: { options: readonly T[]; value: T[]; onToggle: (v: T) => void; label: string }) {
  return (
    <div className={ui.chips} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o} type="button" className={`${ui.chip} ${value.includes(o) ? ui.chipOn : ''}`} aria-pressed={value.includes(o)} onClick={() => onToggle(o)}>
          {LABEL[o] ?? o}
        </button>
      ))}
    </div>
  );
}

function Choice<T extends string>({ options, value, onChange, label }: { options: readonly T[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div className={ui.chips} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o} type="button" role="radio" aria-checked={value === o} className={`${ui.chip} ${value === o ? ui.chipOn : ''}`} onClick={() => onChange(o)}>
          {LABEL[o] ?? o}
        </button>
      ))}
    </div>
  );
}

interface Idea { label: string; lat: number; lon: number; name: string; why: string; distanceKm: number }

export default function PlannerForm({ initialDestination = '' }: { initialDestination?: string }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [d, setD] = useState<Draft>(fresh);
  const [restored, setRestored] = useState(false);
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const [ideasOpen, setIdeasOpen] = useState(false);
  const [ideas, setIdeas] = useState<Idea[] | null>(null);
  const [ideasBusy, setIdeasBusy] = useState(false);
  const [ideasError, setIdeasError] = useState('');

  // Restore an unfinished plan (kept in this browser only) so a failed request loses nothing.
  useEffect(() => {
    let saved: Draft | null = null;
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) saved = { ...fresh(), ...JSON.parse(raw) } as Draft;
    } catch {
      saved = null;
    }
    // A draft with past dates gets fresh dates.
    if (saved && daysBetween(todayIso(), saved.startDate) < 0) saved = { ...saved, startDate: fresh().startDate, endDate: fresh().endDate };
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time restore from browser storage after mount
    if (saved && !initialDestination) setD(saved);
    setRestored(true);
  }, [initialDestination]);

  useEffect(() => {
    if (!restored) return;
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(d));
    } catch {
      /* storage unavailable: the form still works */
    }
  }, [d, restored]);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((p) => ({ ...p, [k]: v }));
  const toggle = <K extends 'interests' | 'diet'>(k: K, v: Draft[K][number]) =>
    setD((p) => ({ ...p, [k]: (p[k] as string[]).includes(v) ? (p[k] as string[]).filter((x) => x !== v) : [...(p[k] as string[]), v] }));

  const nights = Math.max(0, daysBetween(d.startDate, d.endDate));
  const days = nights + 1;

  const validate = (upTo: number): Record<string, string> => {
    // Zod skips cross-field rules (e.g. end date after start date) while any field is invalid,
    // so fields from later steps get harmless placeholders when checking an earlier step.
    const candidate = toRequest(d);
    if (upTo < 2) {
      candidate.origin = { label: 'placeholder', lat: 0, lon: 0 };
      candidate.stops = candidate.stops.map((x, i) => ({ label: 'placeholder', lat: 1 + i, lon: 1 + i, nights: x.nights }));
    }
    if (upTo < 1) candidate.budget = { amount: 1, currency: d.currency };
    const r = tripRequestSchema.safeParse(candidate);
    if (r.success) return {};
    const fe = z.flattenError(r.error).fieldErrors as Record<string, string[] | undefined>;
    const allowed = new Set(STEPS.slice(0, upTo + 1).flatMap((x) => x.fields as readonly string[]));
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(fe)) if (v?.[0] && allowed.has(k)) out[k] = v[0];
    if (allowed.has('origin') && !d.origin) out.origin = 'Choose where you’re starting from.';
    if (allowed.has('stops') && d.stops.some((x) => !x.place)) out.stops = 'Choose each destination from the list, or remove it.';
    return out;
  };

  const next = () => {
    const e = validate(step);
    setErrors(e);
    if (Object.keys(e).length === 0) setStep((n) => n + 1);
  };

  const submit = async () => {
    const e = validate(STEPS.length - 1);
    setErrors(e);
    if (Object.keys(e).length) {
      setStep(STEPS.findIndex((x) => x.fields.some((f) => e[f])));
      return;
    }
    setBusy(true);
    setFailure('');
    const r = await apiFetch<{ trip: { id: string } }>('/api/trips', { method: 'POST', json: toRequest(d) });
    if (r.ok) {
      try {
        localStorage.removeItem(DRAFT_KEY);
      } catch {
        /* ignore */
      }
      router.push(`/trips/${r.data.trip.id}`);
      return;
    }
    setBusy(false);
    if (r.data.details) {
      const fe: Record<string, string> = {};
      for (const [k, v] of Object.entries(r.data.details)) if (v?.[0]) fe[k] = v[0];
      setErrors(fe);
    }
    setFailure(r.data.message ?? 'Planning failed. Your answers are saved; please try again.');
  };

  const getIdeas = async () => {
    if (!d.origin) {
      setIdeasError('Choose where you’re starting from first.');
      return;
    }
    if (!d.interests.length) {
      setIdeasError('Pick at least one interest.');
      return;
    }
    setIdeasBusy(true);
    setIdeasError('');
    const r = await apiFetch<{ ideas: Idea[] }>('/api/trips/suggest', {
      method: 'POST',
      json: { origin: d.origin, interests: d.interests, days, month: d.startDate.slice(0, 7), budget: Number(d.budget) || 1, currency: d.currency, travellers: d.adults + d.children },
    });
    setIdeasBusy(false);
    if (!r.ok) return setIdeasError(r.data.message ?? 'Couldn’t get ideas right now.');
    setIdeas(r.data.ideas);
    if (!r.data.ideas.length) setIdeasError('No ideas could be checked against the map right now. Try again or type a destination.');
  };

  const summary = useMemo(() => `${days} day${days > 1 ? 's' : ''} · ${d.adults + d.children} traveller${d.adults + d.children > 1 ? 's' : ''}`, [days, d.adults, d.children]);

  if (!loading && !user) {
    return (
      <div className={s.formCard}>
        <p className={s.legend}>Log in to plan a trip</p>
        <p className={s.hint}>Your plans are saved to your account and stay private unless you share them.</p>
        <Link href="/" className={ui.primary}>Log in or sign up</Link>
      </div>
    );
  }

  if (busy) {
    return (
      <div className={s.formCard} role="status" aria-live="polite">
        <div className={s.progress}>
          <div className={s.spinner} aria-hidden="true" />
          <p className={s.legend}>Planning your trip…</p>
          <p className={s.hint}>This usually takes 20 to 60 seconds. Please keep this page open.</p>
          <ol>
            <li>Finding real places, opening hours and Travora businesses near {d.stops.map((x) => x.place?.label.split(',')[0]).filter(Boolean).join(' and ')}</li>
            <li>Checking routes, travel times and the weather forecast</li>
            <li>Drafting the days with AI, then checking every place, time and cost</li>
          </ol>
        </div>
      </div>
    );
  }

  return (
    <form
      className={s.formCard}
      onSubmit={(e) => {
        e.preventDefault();
        if (step < STEPS.length - 1) next();
        else submit();
      }}
      noValidate
    >
      <ol className={s.steps} aria-label="Steps">
        {STEPS.map((x, i) => (
          <li key={x.label} className={`${s.step} ${i === step ? s.stepOn : ''} ${i < step ? s.stepDone : ''}`} aria-current={i === step ? 'step' : undefined}>
            <span className={s.stepLabel}>{i + 1}. {x.label}</span>
          </li>
        ))}
      </ol>

      {failure && (
        <div className={`${s.note} ${s.noteWarn}`} role="alert">
          <span>{failure}</span>
        </div>
      )}

      {step === 0 && (
        <fieldset className={s.fieldset}>
          <legend className={s.legend}>When are you going, and who’s coming?</legend>
          <div className={s.row2}>
            <label className={ui.field}>
              Start date
              <input type="date" className={ui.input} value={d.startDate} min={todayIso()} onChange={(e) => set('startDate', e.target.value)} aria-invalid={!!errors.startDate} />
            </label>
            <label className={ui.field}>
              End date
              <input type="date" className={ui.input} value={d.endDate} min={d.startDate} onChange={(e) => set('endDate', e.target.value)} aria-invalid={!!errors.endDate} />
            </label>
          </div>
          {(errors.startDate || errors.endDate) && <p className={s.fieldError}>{errors.startDate ?? errors.endDate}</p>}
          <p className={s.hint}>{summary}. Trips can be up to 14 days.</p>
          <label className={s.check}>
            <input type="checkbox" checked={d.flexibleDates} onChange={(e) => set('flexibleDates', e.target.checked)} />
            My dates are flexible
          </label>
          <div className={s.row2}>
            <Counter label="Adults" value={d.adults} min={1} max={20} onChange={(n) => set('adults', n)} />
            <Counter label="Children" value={d.children} min={0} max={10} onChange={(n) => set('children', n)} />
          </div>
          <div className={ui.field}>
            <span>Travelling as</span>
            <Choice label="Travelling as" options={GROUP_TYPES} value={d.groupType} onChange={(v) => set('groupType', v)} />
            {errors.groupType && <p className={s.fieldError}>{errors.groupType}</p>}
          </div>
        </fieldset>
      )}

      {step === 1 && (
        <fieldset className={s.fieldset}>
          <legend className={s.legend}>Budget and getting around</legend>
          <div className={s.row2}>
            <label className={ui.field}>
              Total budget for everyone
              <input type="number" inputMode="numeric" min={1} className={ui.input} value={d.budget} onChange={(e) => set('budget', e.target.value)} placeholder="e.g. 40000" aria-invalid={!!errors.budget} />
            </label>
            <label className={ui.field}>
              Currency
              <select className={ui.input} value={d.currency} onChange={(e) => set('currency', e.target.value as Draft['currency'])}>
                {CURRENCIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
          </div>
          {errors.budget && <p className={s.fieldError}>{errors.budget}</p>}
          <details className={s.details}>
            <summary>Split the budget (optional)</summary>
            <div className={s.row2}>
              <label className={ui.field}>Stay<input type="number" inputMode="numeric" min={0} className={ui.input} value={d.stayBudget} onChange={(e) => set('stayBudget', e.target.value)} /></label>
              <label className={ui.field}>Food<input type="number" inputMode="numeric" min={0} className={ui.input} value={d.foodBudget} onChange={(e) => set('foodBudget', e.target.value)} /></label>
              <label className={ui.field}>Transport<input type="number" inputMode="numeric" min={0} className={ui.input} value={d.transportBudget} onChange={(e) => set('transportBudget', e.target.value)} /></label>
            </div>
          </details>
          <div className={ui.field}>
            <span>Getting around</span>
            <Choice label="Getting around" options={TRAVEL_MODES} value={d.travelMode} onChange={(v) => set('travelMode', v)} />
          </div>
          <label className={s.check}>
            <input type="checkbox" checked={d.allowFlights} onChange={(e) => set('allowFlights', e.target.checked)} />
            Flights are fine for long distances
          </label>
          <div className={ui.field}>
            <span>Stay style</span>
            <Choice label="Stay style" options={STAY_STYLES} value={d.stayStyle} onChange={(v) => set('stayStyle', v)} />
          </div>
          <Counter label="People per room" value={d.roomOccupancy} min={1} max={4} onChange={(n) => set('roomOccupancy', n)} />
        </fieldset>
      )}

      {step === 2 && (
        <fieldset className={s.fieldset}>
          <legend className={s.legend}>Where from, and where to?</legend>
          <PlaceSearch label="Starting from" value={d.origin} onChange={(p) => set('origin', p)} error={errors.origin} hint="Only the town is shown if you share the trip." />
          {d.stops.map((stop, i) => (
            <div key={i} className={s.stopRow}>
              <PlaceSearch
                label={d.stops.length > 1 ? `Destination ${i + 1}` : 'Destination'}
                value={stop.place}
                initialQuery={i === 0 ? initialDestination : ''}
                onChange={(p) => setD((prev) => ({ ...prev, stops: prev.stops.map((x, j) => (j === i ? { ...x, place: p } : x)) }))}
              />
              {d.stops.length > 1 && (
                <div className={s.footer}>
                  <label className={ui.field} style={{ maxWidth: 160 }}>
                    Nights here (optional)
                    <input type="number" inputMode="numeric" min={1} max={13} className={ui.input} value={stop.nights} onChange={(e) => setD((prev) => ({ ...prev, stops: prev.stops.map((x, j) => (j === i ? { ...x, nights: e.target.value } : x)) }))} />
                  </label>
                  <button type="button" className={ui.ghost} onClick={() => setD((prev) => ({ ...prev, stops: prev.stops.filter((_, j) => j !== i) }))}>
                    Remove
                  </button>
                </div>
              )}
            </div>
          ))}
          {errors.stops && <p className={s.fieldError}>{errors.stops}</p>}
          {d.stops.length < MAX_STOPS && (
            <button type="button" className={ui.secondary} onClick={() => setD((p) => ({ ...p, stops: [...p.stops, { place: null, nights: '' }] }))} disabled={nights < d.stops.length + 1}>
              + Add another destination
            </button>
          )}
          {nights < d.stops.length + 1 && d.stops.length < MAX_STOPS && <p className={s.hint}>Each destination needs at least one night. Add days to add another stop.</p>}

          <details className={s.details} open={ideasOpen} onToggle={(e) => setIdeasOpen((e.target as HTMLDetailsElement).open)}>
            <summary>Not sure where to go? Get ideas</summary>
            <div className={s.ideas}>
              <p className={s.hint}>Pick what you enjoy. Every idea is checked against the map before it’s shown.</p>
              <Chips label="Interests" options={INTERESTS} value={d.interests} onToggle={(v) => toggle('interests', v)} />
              <button type="button" className={ui.secondary} onClick={getIdeas} disabled={ideasBusy}>
                {ideasBusy ? 'Finding ideas…' : 'Suggest destinations'}
              </button>
              {ideasError && <p className={s.fieldError} role="alert">{ideasError}</p>}
              {ideas?.map((idea) => (
                <button
                  type="button"
                  key={idea.label}
                  className={s.idea}
                  onClick={() => setD((p) => ({ ...p, stops: [{ place: { label: idea.label, lat: idea.lat, lon: idea.lon }, nights: '' }, ...p.stops.filter((x) => x.place).slice(0, MAX_STOPS - 1)] }))}
                >
                  <strong>{idea.name}</strong>
                  <span>{idea.why}</span>
                  <span>About {idea.distanceKm} km away in a straight line · AI suggestion</span>
                </button>
              ))}
            </div>
          </details>
        </fieldset>
      )}

      {step === 3 && (
        <fieldset className={s.fieldset}>
          <legend className={s.legend}>Make it yours (optional)</legend>
          <div className={ui.field}>
            <span>Interests</span>
            <Chips label="Interests" options={INTERESTS} value={d.interests} onToggle={(v) => toggle('interests', v)} />
          </div>
          <div className={ui.field}>
            <span>Pace</span>
            <Choice label="Pace" options={PACES} value={d.pace} onChange={(v) => set('pace', v)} />
          </div>
          <div className={ui.field}>
            <span>Food needs</span>
            <Chips label="Food needs" options={DIETS} value={d.diet} onToggle={(v) => toggle('diet', v)} />
          </div>
          <label className={s.check}>
            <input type="checkbox" checked={d.stepFree} onChange={(e) => set('stepFree', e.target.checked)} />
            Someone needs step-free access (wheelchair, pram or limited mobility)
          </label>
          <label className={ui.field}>
            Must-visit places (optional)
            <input className={ui.input} value={d.mustVisit} onChange={(e) => set('mustVisit', e.target.value)} placeholder="Separate with commas, up to 5" maxLength={400} />
          </label>
          <label className={ui.field}>
            Anything else? (optional)
            <textarea className={ui.textarea} value={d.notes} onChange={(e) => set('notes', e.target.value)} maxLength={500} placeholder="e.g. first trip with grandparents, we love sunsets" />
            <small>{d.notes.length}/500 · Don’t include phone numbers or addresses.</small>
          </label>
          <p className={s.hint}>Your answers are sent to Google Gemini to draft the plan. Names and contact details are never included.</p>
        </fieldset>
      )}

      <div className={s.footer}>
        {step > 0 ? (
          <button type="button" className={ui.secondary} onClick={() => setStep((n) => n - 1)}>
            Back
          </button>
        ) : (
          <span />
        )}
        <button type="submit" className={ui.primary}>
          {step < STEPS.length - 1 ? 'Next' : failure ? 'Try again' : 'Plan my trip'}
        </button>
      </div>
    </form>
  );
}
