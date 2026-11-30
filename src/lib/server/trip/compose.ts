import 'server-only';
import type { CatalogPlace } from '@/lib/trip/catalog';
import { formatMoney } from '@/lib/trip/budget';
import { formatDuration, MODE_LABEL } from '@/lib/trip/geo';
import { DEPART } from '@/lib/trip/assemble';
import { townLabel } from '@/lib/trip/skeleton';
import { hhmmToMin, minToHhmm } from '@/lib/trip/opening-hours';
import type { IntercityLeg, PlanDay, TripRequest } from '@/lib/trip/schema';
import { SAFETY_RULES, userContent } from '../ai';

// ---------------------------------------------------------------- prompt
const PACE_ITEMS: Record<TripRequest['pace'], string> = {
  relaxed: '2–3 sights a day with long breaks',
  balanced: '3–4 sights a day with breaks',
  packed: '4–6 sights a day, still with meals and travel time',
};

export function catalogLine(p: CatalogPlace): string {
  const parts = [p.catalogId, p.name];
  if (p.travora) {
    parts.push(`TRAVORA verified ${p.travora.businessType}`);
    if (p.travora.rating !== null) parts.push(`rating ${p.travora.rating} (${p.travora.reviewCount} reviews)`);
    if (p.travora.rank) parts.push(`rank #${p.travora.rank}`);
    if (p.travora.priceRange) parts.push(`price level ${p.travora.priceRange}/4`);
    if (p.priceFrom) parts.push(`listed from ₹${p.priceFrom.amount}${p.priceFrom.unit ? ` ${p.priceFrom.unit}` : ''}`);
  } else {
    parts.push(p.category);
  }
  parts.push(`${p.distanceKm} km from centre`);
  if (p.openingHours) parts.push(`hours: ${p.openingHours}`);
  if (p.cuisine) parts.push(`cuisine: ${p.cuisine}`);
  if (p.fee) parts.push(`fee: ${p.fee}`);
  if (p.wheelchair) parts.push(`wheelchair: ${p.wheelchair}`);
  return parts.join(' | ').replace(/[\r\n]+/g, ' ');
}

export interface PromptContext {
  req: TripRequest;
  days: Pick<PlanDay, 'dayNumber' | 'date' | 'stopIndex' | 'weather'>[];
  journeys: Pick<IntercityLeg, 'fromLabel' | 'toLabel' | 'day' | 'leg'>[];
  catalog: CatalogPlace[];
  missing: string[];
  /** Language for the text the traveller reads (Settings → Language). English when unset. */
  language?: string;
}

export const PLANNER_SYSTEM = [
  'You are Travora’s trip planner. You build realistic, unhurried day-by-day itineraries.',
  'Use ONLY places from the CATALOGUE, referenced by their id in "ref". Never invent a place, business, address, opening time, price list, phone number, link, train, bus or flight.',
  'Entries marked TRAVORA are verified businesses on Travora: prefer them for stays and meals when they suit the traveller, but never claim availability or bookings.',
  'Keep each day geographically tight: group nearby places and avoid back-and-forth. Respect listed opening hours. Include breakfast, lunch and dinner, rest breaks and travel time; do not fill every hour.',
  'On a day with a JOURNEY, leave enough time for it (it is added to the day for you; do not add it as an item).',
  'Costs are your estimates in the trip currency, per the basis you give: entry tickets per_person, meals per_person, a private guide per_group, rooms per_room_night. Use null when free or unknown. Be realistic, not optimistic.',
  'If the budget looks too small, still plan sensibly and say so in assumptions; never pretend it fits.',
  SAFETY_RULES,
].join('\n');

export function planPrompt(c: PromptContext): string {
  const { req } = c;
  const travellers = req.adults + req.children;
  const lines: string[] = [];
  lines.push('TRIP');
  lines.push(`- From: ${req.origin.label}`);
  lines.push(`- Stops: ${req.stops.map((s, i) => `[${i}] ${s.label}`).join('; ')}`);
  lines.push(`- Dates: ${req.startDate} to ${req.endDate} (${c.days.length} days)`);
  lines.push(`- Travellers: ${req.adults} adult(s)${req.children ? `, ${req.children} child(ren)` : ''}; group: ${req.groupType}; rooms shared by up to ${req.roomOccupancy}`);
  lines.push(`- Total budget: ${formatMoney(req.budget.amount, req.budget.currency)} for everyone (${formatMoney(req.budget.amount / travellers, req.budget.currency)} per person). Currency for all costs: ${req.budget.currency}.`);
  if (req.budget.stay) lines.push(`- Stay budget: ${formatMoney(req.budget.stay, req.budget.currency)}`);
  if (req.budget.food) lines.push(`- Food budget: ${formatMoney(req.budget.food, req.budget.currency)}`);
  if (req.budget.transport) lines.push(`- Transport budget: ${formatMoney(req.budget.transport, req.budget.currency)}`);
  lines.push(`- Getting around: ${req.travelMode.replace('_', ' ')}${req.allowFlights ? '; flights are fine' : '; no flights'}`);
  lines.push(`- Pace: ${req.pace} (${PACE_ITEMS[req.pace]})`);
  lines.push(`- Stay style: ${req.stayStyle}`);
  if (req.interests.length) lines.push(`- Interests: ${req.interests.join(', ')}`);
  if (req.diet.length) lines.push(`- Diet: ${req.diet.join(', ').replace(/_/g, ' ')}`);
  if (req.stepFree) lines.push('- Needs step-free access: prefer places marked wheelchair: yes, avoid treks and long stairs, keep days lighter.');
  if (req.mustVisit.length) lines.push(`- Must visit (include if in the catalogue): ${req.mustVisit.join('; ')}`);
  if (c.missing.length) lines.push(`- Not found near the stops, so leave out: ${c.missing.join('; ')}`);

  lines.push('', 'DAYS');
  for (const d of c.days) {
    const w = d.weather ? ` | forecast: ${d.weather.summary}, ${d.weather.minC}–${d.weather.maxC}°C, ${d.weather.precipitationMm} mm rain` : '';
    lines.push(`- Day ${d.dayNumber} (${d.date}) at stop [${d.stopIndex}] ${req.stops[d.stopIndex].label}${w}`);
  }

  lines.push('', 'JOURNEYS (already scheduled for you; give a suggestion and a cost estimate for each)');
  const homeTown = townLabel(req.origin.label);
  c.journeys.forEach((j, i) => {
    const home = j.toLabel === homeTown;
    const leave = home ? DEPART.home : j.day === 1 && i === 0 ? DEPART.first : DEPART.between;
    const arrive = minToHhmm(hhmmToMin(leave) + j.leg.durationMin);
    const when = home ? `leaves at ${leave}: finish the day's plans before then` : `leaves ${leave}, arrives about ${arrive}: start that day's plans after arrival`;
    lines.push(`- [${i}] Day ${j.day}: ${j.fromLabel} → ${j.toLabel}, ${MODE_LABEL[j.leg.mode]}, about ${Math.round(j.leg.distanceKm)} km, ${formatDuration(j.leg.durationMin)}; ${when}`);
  });
  if (!c.journeys.length) lines.push('- none');

  lines.push('', 'CATALOGUE (id | name | type | details)');
  for (let i = 0; i < req.stops.length; i++) {
    lines.push(`Stop [${i}] ${req.stops[i].label}`);
    // Agencies are shown next to the plan, not scheduled as stops.
    for (const p of c.catalog.filter((x) => x.stopIndex === i && x.kind !== 'agency')) lines.push(catalogLine(p));
  }

  lines.push('', `Return exactly ${c.days.length} days, numbered 1 to ${c.days.length}, and one stay per stop that has nights.`);
  if (req.notes) lines.push('', 'Notes from the traveller:', userContent(req.notes));
  if (c.language && c.language !== 'English') {
    lines.push('', `LANGUAGE: Write every piece of text the traveller reads (titles, descriptions, tips, notes, assumptions) in ${c.language}. Keep JSON keys, enum values, refs and place names exactly as given.`);
  }
  return lines.join('\n');
}

export function dayPrompt(c: PromptContext, dayNumber: number, otherDaysUsed: string[], instruction: string): string {
  return [
    planPrompt({ ...c, days: c.days.filter((d) => d.dayNumber === dayNumber) }),
    '',
    `Plan ONLY day ${dayNumber}. Places already used on other days (do not repeat): ${otherDaysUsed.join(', ') || 'none'}.`,
    instruction ? `The traveller asked for this change:\n${userContent(instruction)}` : '',
  ].join('\n');
}
