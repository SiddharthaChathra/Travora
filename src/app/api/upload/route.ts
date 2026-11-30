import { ok, parseJson, route } from '@/lib/server/http';
import { requireUser } from '@/lib/server/auth';
import { rateLimit } from '@/lib/server/rate-limit';
import { createUploadSlots } from '@/lib/server/storage';
import { uploadRequestSchema } from '@/lib/validations';

/**
 * Step 1 of an upload: returns one-time signed URLs. The browser PUTs each file
 * straight to storage (no 4.5 MB function body limit), then calls
 * /api/upload/complete so the server can validate and publish it.
 */
export const POST = route(async (req) => {
  const me = requireUser(req);
  await rateLimit('upload', me.userId);
  const { files } = await parseJson(req, uploadRequestSchema);
  return ok({ slots: await createUploadSlots(me.userId, files) }, { status: 201 });
});
