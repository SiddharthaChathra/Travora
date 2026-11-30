import { z } from 'zod';
import { db, must } from '@/lib/server/db';
import { badRequest, ok, parseJson, route } from '@/lib/server/http';
import { requireUser } from '@/lib/server/auth';
import { isOwnMediaUrl } from '@/lib/server/storage';
import { SAFETY_RULES, generateJson, userContent, type AiPart } from '@/lib/server/ai';
import { captionJsonSchema, captionPrompt, captionResult } from '@/lib/ai-prompts';

const body = z.object({
  imageUrl: z.string().url().max(1000).optional(),
  notes: z.string().trim().max(500).optional(),
  location: z.string().trim().max(100).optional(),
  tone: z.enum(['friendly', 'fun', 'professional']).default('friendly'),
});
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** Suggests 3 captions with hashtags, from the photo (if given) and the user's notes. */
export const POST = route(async (req) => {
  const me = requireUser(req);
  const input = await parseJson(req, body);
  if (!input.imageUrl && !input.notes) throw badRequest('Add a photo or a few words about the moment.');

  const parts: AiPart[] = [];
  if (input.imageUrl) {
    // Only photos already stored by Travora (validated, EXIF-stripped). No fetching arbitrary URLs.
    if (!isOwnMediaUrl(input.imageUrl)) throw badRequest('Please upload the photo through Travora first.');
    const res = await fetch(input.imageUrl, { signal: AbortSignal.timeout(10_000) });
    const type = res.headers.get('content-type') ?? '';
    const bytes = res.ok ? Buffer.from(await res.arrayBuffer()) : null;
    if (!bytes || !type.startsWith('image/') || bytes.length > MAX_IMAGE_BYTES) throw badRequest('That photo can’t be used for suggestions.');
    parts.push({ type: 'image', data: bytes.toString('base64'), mime_type: type.split(';')[0] });
  }

  const me2 = must(await db().from('users').select('role').eq('id', me.userId).single()) as { role: 'traveller' | 'business' };
  let businessType: string | undefined;
  if (me2.role === 'business') {
    const bp = must(await db().from('business_profiles').select('business_type').eq('user_id', me.userId).maybeSingle()) as { business_type: string } | null;
    businessType = bp?.business_type === 'agency' ? 'travel agency' : bp?.business_type;
  }
  const p = captionPrompt({ audience: me2.role, tone: input.tone, notes: input.notes, location: input.location, hasImage: parts.length > 0, businessType });
  parts.unshift({ type: 'text', text: `${p.text}${input.notes ? `\n${userContent(input.notes)}` : ''}` });

  const result = await generateJson({
    userId: me.userId,
    system: `${p.system}\n${SAFETY_RULES}`,
    input: parts,
    jsonSchema: captionJsonSchema,
    schema: captionResult,
    maxOutputTokens: 800,
  });
  // Normalise hashtags (no '#', no duplicates).
  return ok({
    options: result.options.map((o) => ({ caption: o.caption, hashtags: [...new Set(o.hashtags.map((h) => h.replace(/^#/, '')))] })),
  });
});
