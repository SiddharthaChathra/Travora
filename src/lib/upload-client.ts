'use client';

import { Upload } from 'tus-js-client';
import { apiFetch } from './api-client';

export interface UploadedMedia {
  url: string;
  type: 'image' | 'video';
  size: number;
  width?: number;
  height?: number;
}

interface Slot {
  path: string;
  token: string;
  bucket: string;
  resumableEndpoint: string;
}

type UploadResult = { ok: true; media: UploadedMedia[] } | { ok: false; message: string };

/** Supabase requires exactly 6 MB chunks for resumable uploads. */
const CHUNK_SIZE = 6 * 1024 * 1024;

/**
 * Resumable (TUS) upload of one file to its signed quarantine slot. Dropped
 * connections retry and continue from the last confirmed byte, so large
 * videos survive flaky mobile networks.
 */
function uploadResumable(file: File, slot: Slot, onProgress?: (sent: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const upload = new Upload(file, {
      endpoint: slot.resumableEndpoint,
      retryDelays: [0, 3000, 5000, 10000, 20000],
      chunkSize: CHUNK_SIZE,
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      headers: { 'x-signature': slot.token, 'x-upsert': 'false' },
      metadata: { bucketName: slot.bucket, objectName: slot.path, contentType: file.type, cacheControl: '3600' },
      onProgress: (sent) => onProgress?.(sent),
      onError: reject,
      onSuccess: () => resolve(),
    });
    upload.start();
  });
}

/**
 * Uploads files directly to storage, then asks the server to validate and
 * publish them. Files never pass through our serverless functions, so the
 * ~4.5 MB request-body limit doesn't apply.
 */
export async function uploadMedia(files: File[], onProgress?: (fraction: number) => void): Promise<UploadResult> {
  const slots = await apiFetch<{ slots: Slot[] }>('/api/upload', {
    method: 'POST',
    json: { files: files.map((f) => ({ name: f.name, size: f.size, contentType: f.type })) },
  });
  if (!slots.ok) return { ok: false, message: slots.data.message || 'Could not start the upload.' };

  const total = files.reduce((n, f) => n + f.size, 0) || 1;
  const sent = new Array<number>(files.length).fill(0);
  try {
    await Promise.all(
      slots.data.slots.map((slot, i) =>
        uploadResumable(files[i], slot, (bytes) => {
          sent[i] = bytes;
          onProgress?.(sent.reduce((a, b) => a + b, 0) / total);
        }),
      ),
    );
  } catch {
    return { ok: false, message: 'Upload interrupted. Check your connection and try again.' };
  }

  const done = await apiFetch<{ media: UploadedMedia[] }>('/api/upload/complete', {
    method: 'POST',
    json: { paths: slots.data.slots.map((s) => s.path) },
  });
  if (!done.ok) return { ok: false, message: done.data.message || 'Upload could not be processed.' };
  return { ok: true, media: done.data.media };
}
