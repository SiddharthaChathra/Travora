import 'server-only';
import crypto from 'crypto';
import sharp from 'sharp';
import { db } from './db';
import { serverEnv } from './env';
import { badRequest, forbidden } from './http';
import { ALLOWED_UPLOAD_TYPES, MAX_FILES_PER_UPLOAD, kindOfDeclaredType, maxBytesFor, sniffMediaType, type MediaKind } from './media';

export const MEDIA_BUCKET = 'media';
/** Private bucket that browsers upload into directly via one-time signed URLs. */
export const PENDING_BUCKET = 'uploads-pending';

const SNIFF_BYTES = 64;
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

export interface StoredMedia {
  url: string;
  type: MediaKind;
  width?: number;
  height?: number;
  size: number;
}

export interface UploadSlot {
  path: string;
  /** One-time token; sent as `x-signature` on the resumable (TUS) upload. */
  token: string;
  bucket: string;
  /** TUS endpoint on the direct storage hostname (recommended for large files). */
  resumableEndpoint: string;
  /** Simple single-request upload URL (fallback for tiny files and tests). */
  uploadUrl: string;
}

function resumableEndpoint(): string {
  const url = new URL(serverEnv().NEXT_PUBLIC_SUPABASE_URL);
  url.hostname = url.hostname.replace(/\.supabase\.co$/, '.storage.supabase.co');
  // The `/sign` variant authorises the upload with the signed token in `x-signature`.
  return `${url.origin}/storage/v1/upload/resumable/sign`;
}

/** Public URL prefix for objects in our bucket; posts may only reference these. */
export function mediaUrlPrefix(): string {
  return `${serverEnv().NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${MEDIA_BUCKET}/`;
}

export function isOwnMediaUrl(url: string): boolean {
  return url.startsWith(mediaUrlPrefix());
}

/**
 * Step 1 of a direct upload: validates what the client says it will send and
 * returns one-time signed URLs scoped to the user's own quarantine folder.
 * The declared type/size are only a pre-check; finalizeUpload re-verifies the bytes.
 */
export async function createUploadSlots(
  userId: string,
  files: { name: string; size: number; contentType: string }[],
): Promise<UploadSlot[]> {
  if (files.length === 0) throw badRequest('No files to upload.');
  if (files.length > MAX_FILES_PER_UPLOAD) throw badRequest(`Upload at most ${MAX_FILES_PER_UPLOAD} files at a time.`);

  return Promise.all(
    files.map(async (file) => {
      const kind = kindOfDeclaredType(file.contentType);
      if (!kind || !ALLOWED_UPLOAD_TYPES.includes(file.contentType)) {
        throw badRequest(`"${file.name}" is not a supported photo or video (JPEG, PNG, WebP, GIF, MP4, MOV, WebM).`);
      }
      if (file.size > maxBytesFor(kind)) {
        throw badRequest(`"${file.name}" is too large. Max ${maxBytesFor(kind) / 1024 / 1024} MB.`);
      }
      const path = `${userId}/${crypto.randomUUID()}`;
      const { data, error } = await db().storage.from(PENDING_BUCKET).createSignedUploadUrl(path);
      if (error) throw error;
      return { path, token: data.token, bucket: PENDING_BUCKET, resumableEndpoint: resumableEndpoint(), uploadUrl: data.signedUrl };
    }),
  );
}

async function readHead(path: string): Promise<Uint8Array> {
  const { data, error } = await db().storage.from(PENDING_BUCKET).createSignedUrl(path, 60);
  if (error) throw error;
  const res = await fetch(data.signedUrl, { headers: { Range: `bytes=0-${SNIFF_BYTES - 1}` } });
  if (!res.ok) throw new Error(`Could not read uploaded file head (${res.status})`);
  return new Uint8Array(await res.arrayBuffer()).subarray(0, SNIFF_BYTES);
}

/** Decodes and re-encodes an image to WebP, stripping EXIF/XMP (including GPS) and neutralising polyglots. */
export async function reencodeImage(raw: Uint8Array, animated: boolean) {
  const out = await sharp(raw, { animated, limitInputPixels: 50_000_000 })
    .rotate() // apply EXIF orientation before metadata is dropped
    .resize({ width: 2160, height: 2160, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: animated ? 82 : 84 })
    .toBuffer({ resolveWithObject: true });
  return { body: out.data, width: out.info.width, height: out.info.height };
}

const removePending = (path: string) => db().storage.from(PENDING_BUCKET).remove([path]);

/**
 * Step 2 of a direct upload: verifies ownership, real file type (magic bytes)
 * and size, then publishes the file to the media bucket. The quarantined
 * original is always deleted, whether or not it passes.
 */
export async function finalizeUpload(userId: string, path: string): Promise<StoredMedia> {
  if (!new RegExp(`^${UUID}/${UUID}$`, 'i').test(path)) throw badRequest('Invalid upload reference.');
  if (!path.startsWith(`${userId}/`)) throw forbidden('This upload belongs to another account.');

  const { data: info, error } = await db().storage.from(PENDING_BUCKET).info(path);
  if (error || !info) throw badRequest('Upload not found. Please try uploading again.');

  try {
    const sniffed = sniffMediaType(await readHead(path));
    if (!sniffed) throw badRequest('That file is not a supported photo or video.');
    const size = info.size ?? 0;
    if (size > maxBytesFor(sniffed.kind)) throw badRequest(`File is too large. Max ${maxBytesFor(sniffed.kind) / 1024 / 1024} MB.`);

    const destination = `${path}.${sniffed.kind === 'image' ? 'webp' : sniffed.ext}`;

    if (sniffed.kind === 'image') {
      const { data: blob, error: dlError } = await db().storage.from(PENDING_BUCKET).download(path);
      if (dlError || !blob) throw dlError ?? new Error('download failed');
      const image = await reencodeImage(new Uint8Array(await blob.arrayBuffer()), sniffed.mime === 'image/gif');
      const { error: upError } = await db().storage.from(MEDIA_BUCKET).upload(destination, image.body, {
        contentType: 'image/webp',
        cacheControl: '31536000',
        upsert: false,
      });
      if (upError) throw upError;
      return { url: mediaUrlPrefix() + destination, type: 'image', width: image.width, height: image.height, size: image.body.byteLength };
    }

    // Videos are moved without being downloaded. The stored content type was
    // declared by the browser, so it must match what the bytes actually are.
    if (info.contentType !== sniffed.mime) throw badRequest('The video’s file type doesn’t match its contents.');
    const { error: moveError } = await db().storage.from(PENDING_BUCKET).move(path, destination, { destinationBucket: MEDIA_BUCKET });
    if (moveError) throw moveError;
    return { url: mediaUrlPrefix() + destination, type: 'video', size };
  } finally {
    await removePending(path);
  }
}
