import { describe, expect, it } from 'vitest';
import { dailySummaries } from '@/lib/server/trip/providers/weather';

const hourly = (time: string, t: number, rain: number, symbol = 'rain') => ({
  time,
  data: { instant: { details: { air_temperature: t } }, next_1_hours: { summary: { symbol_code: symbol }, details: { precipitation_amount: rain } } },
});
const sixHourly = (time: string, t: number, rain: number, symbol = 'partlycloudy_day') => ({
  time,
  data: { instant: { details: { air_temperature: t } }, next_6_hours: { summary: { symbol_code: symbol }, details: { precipitation_amount: rain } } },
});

describe('MET Norway daily summaries', () => {
  it('summarises hourly days and 6-hourly days, counting each period’s rain once', () => {
    // Longitude 0 so local date = UTC date.
    const points = [
      ...Array.from({ length: 24 }, (_, h) => hourly(`2026-12-01T${String(h).padStart(2, '0')}:00:00Z`, 20 + (h % 6), 0.5, h === 12 ? 'heavyrain' : 'cloudy')),
      ...['00', '06', '12', '18'].map((h) => sixHourly(`2026-12-05T${h}:00:00Z`, 18 + Number(h) / 6, 2)),
      sixHourly('2026-12-09T00:00:00Z', 10, 0), // a lone point is not a day's forecast
    ];
    const days = dailySummaries(points as never, 0, '2026-11-17T00:00:00Z');
    expect(days['2026-12-01']).toMatchObject({ summary: 'Heavy rain', minC: 20, maxC: 25, precipitationMm: 12 });
    expect(days['2026-12-05']).toMatchObject({ summary: 'Partly sunny', minC: 18, maxC: 21, precipitationMm: 8 });
    expect(days['2026-12-09']).toBeUndefined();
    expect(days['2026-12-01'].source.provider).toBe('met_norway');
  });
});
