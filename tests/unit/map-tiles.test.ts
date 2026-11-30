import fs from 'fs';
import { describe, expect, it } from 'vitest';

describe('MapLibre worker', () => {
  it('the served worker matches the installed maplibre-gl version', () => {
    const installed = JSON.parse(fs.readFileSync('node_modules/maplibre-gl/package.json', 'utf8')).version;
    const src = fs.readFileSync('src/lib/map-tiles.ts', 'utf8');
    expect(src).toContain(`MAPLIBRE_VERSION = '${installed}'`);
    const served = fs.readFileSync(`public/vendor/maplibre-gl-worker-${installed}.mjs`, 'utf8');
    expect(served).toBe(fs.readFileSync('node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs', 'utf8'));
  });
});
