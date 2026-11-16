import { ok, parseJson, route } from '@/lib/server/http';
import { requireUser } from '@/lib/server/auth';
import { finalizeUpload } from '@/lib/server/storage';
import { uploadCompleteSchema } from '@/lib/validations';

/**
 * Step 2 of an upload: each file is checked by its real bytes, size-limited,
 * re-encoded (images, stripping EXIF/GPS) and published. Returns the media
 * URLs to attach to a post or story.
 */
export const POST = route(async (req) => {
  const me = requireUser(req);
  const { paths } = await parseJson(req, uploadCompleteSchema);
  const media = [];
  for (const path of paths) media.push(await finalizeUpload(me.userId, path));
  return ok({ media }, { status: 201 });
});
