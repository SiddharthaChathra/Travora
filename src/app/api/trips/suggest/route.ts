import { z } from 'zod';
import { requireUser } from '@/lib/server/auth';
import { aiEnabled, AiUnavailable, generateJson, SAFETY_RULES, userContent } from '@/lib/server/ai';
import { searchPlaces } from '@/lib/server/geocode';
import { ok, parseJson, route } from '@/lib/server/http';
import { rateLimit } from '@/lib/server/rate-limit';
import { haversineKm } from '@/lib/trip/geo';
import { CURRENCIES, INTERESTS, placeInput } from '@/lib/trip/schema';

export const maxDuration = 60;

const body = z.object({
  origin: placeInput,
  interests: z.array(z.enum(INTERESTS)).min(1, 'Pick at least one interest.').max(INTERESTS.length),
  days: z.number().int().min(1).max(14),
  month: z.string().regex(/^\d{4}-\d{2}$/),
  budget: z.number().positive().max(100_000_000),
  currency: z.enum(CURRENCIES),
  travellers: z.number().int().min(1).max(30),
  notes: z.string().trim().max(300).default(''),
});

const answer = z.object({
  ideas: z
    .array(z.object({ name: z.string().trim().min(2).max(80), region: z.string().trim().max(80), country: z.string().trim().max(60), why: z.string().trim().max(240) }))
    .min(1)
    .max(6),
});
const answerJson = {
  type: 'object',
  properties: {
    ideas: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'A real town, city or well-known area (not a hotel).' },
          region: { type: 'string', description: 'State or province.' },
          country: { type: 'string' },
          why: { type: 'string', description: 'One sentence on why it suits the traveller. No prices or invented facts.' },
        },
        required: ['name', 'region', 'country', 'why'],
      },
    },
  },
  required: ['ideas'],
};

/**
 * Destination ideas for travellers who know the kind of trip but not where. Each idea is checked
 * against the geocoder; ideas that don't resolve to a real place are dropped.
 */
export const POST = route(async (req) => {
  const me = requireUser(req);
  const input = await parseJson(req, body);
  if (!aiEnabled()) throw new AiUnavailable('The trip planner isn’t switched on yet.');
  await rateLimit('tripPlan', me.userId);

  const result = await generateJson({
    userId: me.userId,
    system: `You suggest realistic travel destinations reachable from the traveller's starting point within their time. Prefer places that suit the month's typical weather. ${SAFETY_RULES}`,
    input: [
      `Starting from: ${input.origin.label}`,
      `Trip length: ${input.days} days in ${input.month}`,
      `Travellers: ${input.travellers}; total budget ${input.budget} ${input.currency}`,
      `Interests: ${input.interests.join(', ')}`,
      'Suggest 5 different destinations.',
      input.notes ? `Notes:\n${userContent(input.notes)}` : '',
    ].join('\n'),
    jsonSchema: answerJson,
    schema: answer,
    maxOutputTokens: 1200,
  });

  const ideas = [];
  for (const idea of result.ideas.slice(0, 5)) {
    try {
      const [place] = await searchPlaces(`${idea.name}, ${idea.region}, ${idea.country}`);
      if (!place) continue;
      ideas.push({ label: place.label, lat: place.lat, lon: place.lon, name: idea.name, why: idea.why, distanceKm: Math.round(haversineKm(input.origin, place)) });
    } catch {
      // Geocoder busy: skip this idea rather than show an unchecked place.
    }
  }
  return ok({ ideas });
});
