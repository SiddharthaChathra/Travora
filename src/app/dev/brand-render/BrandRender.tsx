'use client';

import { useEffect } from 'react';
import { createCameraLogo } from '@/components/brand/camera-logo-scene';

declare global {
  interface Window {
    /**
     * Renders the still logo into a width×height PNG (data URL), trimmed to the
     * mark and centred with `padding` (fraction of the shorter side).
     * `background: 'tile'` paints the app-icon tile behind it.
     */
    renderTravoraLogo?: (width: number, height: number, background?: 'none' | 'tile', padding?: number) => string;
    renderTravoraFrame?: (t: number, width: number, height: number) => string;
  }
}

/** Bounding box of pixels with visible alpha. */
function opaqueBounds(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const { data } = ctx.getImageData(0, 0, w, h);
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 8) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  return maxX < 0 ? { x: 0, y: 0, w, h } : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

export default function BrandRender() {
  useEffect(() => {
    window.renderTravoraLogo = (width, height, background = 'none', padding = 0.06) => {
      // Render large, then trim and scale down for crisp small icons.
      const RW = 1600, RH = 1200;
      const canvas = document.createElement('canvas');
      const logo = createCameraLogo(canvas, { preserveDrawingBuffer: true });
      logo.resize(RW, RH);
      logo.setStillPose();
      logo.render();

      const raw = document.createElement('canvas');
      raw.width = canvas.width;
      raw.height = canvas.height;
      const rg = raw.getContext('2d', { willReadFrequently: true })!;
      rg.drawImage(canvas, 0, 0);
      const box = opaqueBounds(rg, raw.width, raw.height);
      logo.dispose();

      const out = document.createElement('canvas');
      out.width = width;
      out.height = height;
      const g = out.getContext('2d')!;
      if (background === 'tile') {
        const grd = g.createLinearGradient(0, 0, width, height);
        grd.addColorStop(0, '#ffffff');
        grd.addColorStop(1, '#d6e8fa');
        g.fillStyle = grd;
        g.fillRect(0, 0, width, height);
      }
      const pad = Math.min(width, height) * padding;
      const scale = Math.min((width - 2 * pad) / box.w, (height - 2 * pad) / box.h);
      const dw = box.w * scale, dh = box.h * scale;
      g.imageSmoothingQuality = 'high';
      g.drawImage(raw, box.x, box.y, box.w, box.h, (width - dw) / 2, (height - dh) / 2, dw, dh);
      return out.toDataURL('image/png');
    };
    // Single animation frame at time t (seconds), for reviewing the intro.
    window.renderTravoraFrame = (t, width, height) => {
      const canvas = document.createElement('canvas');
      const logo = createCameraLogo(canvas, { preserveDrawingBuffer: true });
      logo.resize(width, height);
      logo.update(t, t);
      logo.render();
      const url = canvas.toDataURL('image/png');
      logo.dispose();
      return url;
    };
    document.body.dataset.ready = 'true';
  }, []);

  return <p style={{ fontFamily: 'system-ui', padding: 24 }}>Brand render helper (development only).</p>;
}
