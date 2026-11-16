import { badRequest, ok, route } from '@/lib/server/http';
import { requireUser } from '@/lib/server/auth';
import { rateLimit } from '@/lib/server/rate-limit';
import { MAX_FILES_PER_UPLOAD } from '@/lib/server/media';
import { storeUpload } from '@/lib/server/storage';

/**
 * Authenticated media upload. Each file is type-checked by magic bytes,
 * size-limited, re-encoded (images, stripping EXIF/GPS) and stored in
 * Supabase Storage. Returns URLs to attach to a post or story.
 */
export const POST = route(async (req) => {
  const me = requireUser(req);
  await rateLimit('upload', me.userId);

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw badRequest('Send files as multipart/form-data in the "media" field.');
  }
  const files = form.getAll('media').filter((f): f is File => typeof f !== 'string');
  if (files.length === 0) throw badRequest('No files uploaded.');
  if (files.length > MAX_FILES_PER_UPLOAD) throw badRequest(`Upload at most ${MAX_FILES_PER_UPLOAD} files at a time.`);

  const media = [];
  for (const file of files) media.push(await storeUpload(me.userId, file));
  return ok({ media }, { status: 201 });
});
