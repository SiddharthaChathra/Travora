import 'server-only';
import { cached, fetchJson } from '../fetch';

/**
 * Daily exchange rates from open.er-api.com (free, attribution required: "Rates By Exchange Rate API").
 * Used only to show Travora listing prices (in INR) in the trip currency.
 */
export async function inrRate(to: string): Promise<number | null> {
  if (to === 'INR') return 1;
  try {
    const rates = await cached('fx:v1:INR', 12 * 3600, async () => {
      const { data } = await fetchJson<{ result: string; rates: Record<string, number> }>('exchange_rates', 'https://open.er-api.com/v6/latest/INR', { timeoutMs: 6000 });
      if (data.result !== 'success') throw new Error('rates unavailable');
      return data.rates;
    });
    const r = rates[to];
    return typeof r === 'number' && r > 0 ? r : null;
  } catch (e) {
    console.warn('[trip] exchange rates unavailable:', e instanceof Error ? e.message : e);
    return null;
  }
}
