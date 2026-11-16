/**
 * Free raster tiles. OpenStreetMap's standard tiles need no key; their usage policy asks for
 * attribution and light use (https://operations.osmfoundation.org/policies/tiles/).
 * CARTO basemaps now require an API key, so they are no longer used.
 * Dark mode is a CSS filter on these tiles (see `.tv-map-tiles` in globals.css).
 */
export const OSM_TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
