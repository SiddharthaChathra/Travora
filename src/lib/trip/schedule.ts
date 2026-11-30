/**
 * Day scheduling (pure): fits each item after the previous one plus the real travel time,
 * moves visits into known opening hours where possible, and flags what still doesn't fit.
 */
import { checkHours, hhmmToMin, minToHhmm, nextFit, type WeekHours } from './opening-hours';
import type { PlanDay, PlanItem, PlanWarning } from './schema';

export interface ScheduleOptions {
  dayEndMin?: number;
  /** Extra minutes after any travel (parking, finding the entrance, queues). */
  bufferMin?: number;
  /** Local travel above this many minutes in one day gets a warning. */
  maxTravelMin?: number;
  hoursOf: (item: PlanItem) => WeekHours | null;
}

export const DAY_END_MIN = 22 * 60 + 30;
export const TRAVEL_BUFFER_MIN = 10;
export const MAX_LOCAL_TRAVEL_MIN = 4 * 60;

export function scheduleDay(day: PlanDay, opts: ScheduleOptions): { items: PlanItem[]; warnings: PlanWarning[] } {
  const dayEnd = opts.dayEndMin ?? DAY_END_MIN;
  const buffer = opts.bufferMin ?? TRAVEL_BUFFER_MIN;
  const warnings: PlanWarning[] = [];
  const out: PlanItem[] = [];
  let cursor: number | null = null;
  let localTravel = 0;

  for (const item of day.items) {
    const planned = hhmmToMin(item.start);
    const travel = item.travelFromPrev?.durationMin ?? 0;
    if (item.kind !== 'transfer') localTravel += travel;
    const earliest: number = cursor === null ? planned : cursor + travel + (travel > 0 ? buffer : 0);
    let start = Math.max(planned, earliest);
    if (cursor !== null && start - planned > 30) {
      warnings.push({
        code: 'shifted',
        severity: 'info',
        day: day.dayNumber,
        itemId: item.id,
        message: `“${item.title}” moved to ${minToHhmm(start)} to allow for travel from the previous stop.`,
      });
    }

    const week = item.place ? opts.hoursOf(item) : null;
    let hoursCheck: PlanItem['hoursCheck'] = item.place ? 'unknown' : 'n/a';
    if (week && item.kind !== 'checkin' && item.kind !== 'transfer') {
      hoursCheck = checkHours(week, day.date, minToHhmm(start), item.durationMin);
      if (hoursCheck === 'closed' && start < 1440) {
        const fit = nextFit(week, day.date, start, item.durationMin);
        if (fit !== null && fit + item.durationMin <= dayEnd && fit - start <= 180) {
          warnings.push({
            code: 'moved_for_hours',
            severity: 'info',
            day: day.dayNumber,
            itemId: item.id,
            message: `“${item.title}” moved to ${minToHhmm(fit)} because it opens then.`,
          });
          start = fit;
          hoursCheck = 'open';
        } else {
          warnings.push({
            code: 'closed',
            severity: 'warn',
            day: day.dayNumber,
            itemId: item.id,
            message: `“${item.title}” looks closed at ${minToHhmm(start)} on this day according to its listed hours. Pick another time or day.`,
          });
        }
      }
    }

    out.push({ ...item, start: minToHhmm(start), hoursCheck });
    cursor = start + item.durationMin;
  }

  if (cursor !== null && cursor > dayEnd) {
    warnings.push({
      code: 'overrun',
      severity: 'warn',
      day: day.dayNumber,
      message: `Day ${day.dayNumber} runs until ${cursor >= 1440 ? 'after midnight' : minToHhmm(cursor)} once travel time is included. Remove or shorten something.`,
    });
  }
  if (localTravel > (opts.maxTravelMin ?? MAX_LOCAL_TRAVEL_MIN)) {
    warnings.push({
      code: 'long_travel',
      severity: 'warn',
      day: day.dayNumber,
      message: `Day ${day.dayNumber} has about ${Math.round(localTravel / 60)} hours of local travel. Group nearby places together or drop one.`,
    });
  }
  return { items: out, warnings };
}
