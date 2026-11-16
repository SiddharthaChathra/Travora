import 'server-only';
import crypto from 'crypto';
import sharp from 'sharp';
import { db } from './db';
import { serverEnv } from './env';
import { badRequest } from './http';
import { maxBytesFor, sniffMediaType, type MediaKind } from './media';

export const MEDIA_BUCKET = 'media';

export interface StoredMedia {
  url: string;
  type: MediaKind;
  width?: number;
  height?: number;
  size: number;
}

/** Public URL prefix for objects in our bucket; posts may only reference these. */
export function mediaUrlPrefix(): string {
  return `${serverEnv().NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${MEDIA_BUCKET}/`;
}

export function isOwnMediaUrl(url: string): boolean {
  return url.startsWith(mediaUrlPrefix());
}

/**
 * Validates and stores one uploaded file.
 * Images are decoded and re-encoded, which strips all EXIF/XMP metadata
 * (including GPS location) and neutralises polyglot files.
 */
export async function storeUpload(userId: string, file: File): Promise<StoredMedia> {
  const raw = new Uint8Array(await file.arrayBuffer());
  const sniffed = sniffMediaType(raw);
  if (!sniffed) throw badRequest(`"${file.name}" is not a supported image or video.`);
  if (raw.byteLength > maxBytesFor(sniffed.kind)) {
    throw badRequest(`"${file.name}" is too large. Max ${maxBytesFor(sniffed.kind) / 1024 / 1024} MB.`);
  }

  let body: Buffer = Buffer.from(raw);
  let contentType: string = sniffed.mime;
  let ext = sniffed.ext;
  let width: number | undefined;
  let height: number | undefined;

  if (sniffed.kind === 'image') {
    const animated = sniffed.mime === 'image/gif';
    const pipeline = sharp(raw, { animated, limitInputPixels: 50_000_000 })
      .rotate() // apply EXIF orientation before metadata is dropped
      .resize({ width: 2160, height: 2160, fit: 'inside', withoutEnlargement: true });
    const out = animated
      ? await pipeline.webp({ quality: 82 }).toBuffer({ resolveWithObject: true })
      : await pipeline.webp({ quality: 84 }).toBuffer({ resolveWithObject: true });
    body = out.data;
    contentType = 'image/webp';
    ext = 'webp';
    width = out.info.width;
    height = out.info.height;
  }
  // Videos are stored as-is; MP4/WebM metadata stripping needs ffmpeg and is
  // tracked as a follow-up in docs/SECURITY.md.

  const path = `${userId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await db().storage.from(MEDIA_BUCKET).upload(path, body, {
    contentType,
    cacheControl: '31536000',
    upsert: false,
  });
  if (error) throw error;

  return { url: mediaUrlPrefix() + path, type: sniffed.kind, width, height, size: body.byteLength };
}
