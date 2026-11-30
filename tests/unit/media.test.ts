import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { maxBytesFor, sniffMediaType } from '@/lib/server/media';

const bytes = (s: string) => new TextEncoder().encode(s);

describe('sniffMediaType (SEC-08)', () => {
  it('detects real images by magic bytes', async () => {
    const img = sharp({ create: { width: 4, height: 4, channels: 3, background: '#09f' } });
    expect(sniffMediaType(await img.clone().jpeg().toBuffer())?.mime).toBe('image/jpeg');
    expect(sniffMediaType(await img.clone().png().toBuffer())?.mime).toBe('image/png');
    expect(sniffMediaType(await img.clone().webp().toBuffer())?.mime).toBe('image/webp');
    expect(sniffMediaType(await img.clone().gif().toBuffer())?.mime).toBe('image/gif');
  });

  it('rejects HTML and SVG even when named like an image', () => {
    expect(sniffMediaType(bytes('<html><script>alert(1)</script></html>'))).toBeNull();
    expect(sniffMediaType(bytes('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'))).toBeNull();
  });

  it('detects MP4 and rejects HEIC (ftyp with an image brand)', () => {
    const mp4 = new Uint8Array([0, 0, 0, 0x18, ...bytes('ftypisom'), 0, 0, 0, 0]);
    expect(sniffMediaType(mp4)?.mime).toBe('video/mp4');
    const heic = new Uint8Array([0, 0, 0, 0x18, ...bytes('ftypheic'), 0, 0, 0, 0]);
    expect(sniffMediaType(heic)).toBeNull();
  });

  it('rejects empty input', () => {
    expect(sniffMediaType(new Uint8Array())).toBeNull();
  });

  it('caps images at 10 MB and videos at 50 MB', () => {
    expect(maxBytesFor('image')).toBe(10 * 1024 * 1024);
    expect(maxBytesFor('video')).toBe(50 * 1024 * 1024);
  });
});

describe('EXIF stripping by re-encoding', () => {
  it('drops GPS metadata from a JPEG', async () => {
    const withExif = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#fff' } })
      .jpeg()
      .withExif({ IFD0: { Make: 'TestCam' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '12/1 58/1 0/1' } })
      .toBuffer();
    expect((await sharp(withExif).metadata()).exif).toBeDefined();

    // Same pipeline as storeUpload().
    const cleaned = await sharp(withExif).rotate().webp({ quality: 84 }).toBuffer();
    expect((await sharp(cleaned).metadata()).exif).toBeUndefined();
  });
});
