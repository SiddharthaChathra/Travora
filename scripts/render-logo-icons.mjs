// Renders the still Travora logo and app icons from the 3D model.
// Requires the dev server: `npm run dev` (or BASE_URL), then `node scripts/render-logo-icons.mjs`.
import fs from 'fs';
import path from 'path';
import { chromium } from '@playwright/test';

const BASE = process.env.BASE_URL ?? 'http://localhost:3100';
const root = path.resolve(import.meta.dirname, '..');

// [file, width, height, background, padding]
const OUTPUTS = [
  ['public/brand/logo-3d.png', 1200, 900, 'none', 0.04],  // inline logo (4:3, transparent)
  ['public/brand/icon-512.png', 512, 512, 'tile', 0.12],  // PWA / store icon
  ['public/brand/icon-192.png', 192, 192, 'tile', 0.12],  // PWA icon
  ['src/app/apple-icon.png', 180, 180, 'tile', 0.12],     // iOS home screen (Next.js file convention)
  ['src/app/icon.png', 64, 64, 'none', 0.02],             // favicon (Next.js file convention)
];

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(`${BASE}/dev/brand-render`, { waitUntil: 'networkidle' });
await page.waitForSelector('body[data-ready="true"]', { timeout: 120000 });

for (const [file, w, h, bg, pad] of OUTPUTS) {
  const dataUrl = await page.evaluate(([w, h, bg, pad]) => window.renderTravoraLogo(w, h, bg, pad), [w, h, bg, pad]);
  const target = path.join(root, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, Buffer.from(dataUrl.split(',')[1], 'base64'));
  console.log(`wrote ${file} (${w}×${h})`);
}
await browser.close();
if (errors.length) {
  console.error('Page errors:', errors);
  process.exit(1);
}
