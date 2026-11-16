'use client';

import { useEffect, useRef, useState } from 'react';
import type * as Leaflet from 'leaflet';
import { apiFetch } from '@/lib/api-client';
import styles from './LocationPicker.module.css';
import { OSM_ATTRIBUTION, OSM_TILES } from '@/lib/map-tiles';

interface Place {
  label: string;
  lat: number;
  lon: number;
}

interface LocationPickerProps {
  latitude: number | null;
  longitude: number | null;
  onPick: (lat: number, lon: number) => void;
  /** Called with the address found for a dropped pin (the user decides whether to use it). */
  onAddressSuggestion?: (address: string) => void;
}

const INDIA = { lat: 20.59, lon: 78.96, zoom: 4 };
const PIN_ZOOM = 16;

const pinIcon = (L: typeof Leaflet) =>
  L.divIcon({
    className: styles.pinWrap,
    html: `<span class="${styles.pin}"><span class="${styles.pinDot}"></span></span>`,
    iconSize: [34, 44],
    iconAnchor: [17, 42],
  });

/**
 * Map for choosing a business location: search an address, tap the map, drag
 * the pin, or use the device location. Leaflet loads only when this mounts.
 */
export default function LocationPicker({ latitude, longitude, onPick, onAddressSuggestion }: LocationPickerProps) {
  const mapEl = useRef<HTMLDivElement>(null);
  const mapRef = useRef<Leaflet.Map | null>(null);
  const markerRef = useRef<Leaflet.Marker | null>(null);
  const leafletRef = useRef<typeof Leaflet | null>(null);
  const onPickRef = useRef(onPick);
  const onSuggestRef = useRef(onAddressSuggestion);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Place[]>([]);
  const [searching, setSearching] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    onPickRef.current = onPick;
    onSuggestRef.current = onAddressSuggestion;
  });

  // Create the map once.
  useEffect(() => {
    let cancelled = false;
    import('leaflet').then((L) => {
      if (cancelled || !mapEl.current || mapRef.current) return;
      leafletRef.current = L;
      const start = latitude !== null && longitude !== null ? { lat: latitude, lon: longitude, zoom: PIN_ZOOM } : INDIA;
      const map = L.map(mapEl.current, { zoomControl: true, attributionControl: true }).setView([start.lat, start.lon], start.zoom);
      L.tileLayer(OSM_TILES, { maxZoom: 19, attribution: OSM_ATTRIBUTION, className: 'tv-map-tiles' }).addTo(map);
      map.on('click', (e: Leaflet.LeafletMouseEvent) => placePin(e.latlng.lat, e.latlng.lng, true));
      mapRef.current = map;
      if (latitude !== null && longitude !== null) placePin(latitude, longitude, false);
    });
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
    // The map is created once; later pin changes go through placePin.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function placePin(lat: number, lon: number, lookUpAddress: boolean) {
    const L = leafletRef.current;
    const map = mapRef.current;
    if (!L || !map) return;
    if (!markerRef.current) {
      markerRef.current = L.marker([lat, lon], { draggable: true, icon: pinIcon(L), keyboard: true, title: 'Business location' }).addTo(map);
      markerRef.current.on('dragend', () => {
        const p = markerRef.current!.getLatLng();
        placePin(p.lat, p.lng, true);
      });
    } else {
      markerRef.current.setLatLng([lat, lon]);
    }
    onPickRef.current(Number(lat.toFixed(6)), Number(lon.toFixed(6)));
    if (lookUpAddress && onSuggestRef.current) {
      apiFetch<{ place: Place | null }>(`/api/geo/reverse?lat=${lat}&lon=${lon}`).then(({ ok, data }) => {
        if (ok && data.place) onSuggestRef.current?.(data.place.label);
      });
    }
  }

  // Debounced address search.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 3) return;
    const timer = setTimeout(async () => {
      setSearching(true);
      const { ok, data } = await apiFetch<{ places: Place[] }>(`/api/geo/search?q=${encodeURIComponent(q)}`);
      setSearching(false);
      if (ok) {
        setResults(data.places);
        setMessage(data.places.length ? null : 'No matches. Try a nearby landmark, or tap the map.');
      } else {
        setResults([]);
        setMessage(data.message || 'Search is unavailable right now. Tap the map instead.');
      }
    }, 600);
    return () => clearTimeout(timer);
  }, [query]);

  function choose(place: Place) {
    setResults([]);
    setQuery('');
    mapRef.current?.setView([place.lat, place.lon], PIN_ZOOM);
    placePin(place.lat, place.lon, false);
    onSuggestRef.current?.(place.label);
  }

  function useMyLocation() {
    if (!navigator.geolocation) {
      setMessage('Your browser can’t share its location. Search or tap the map instead.');
      return;
    }
    setMessage('Finding your location…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setMessage(null);
        mapRef.current?.setView([pos.coords.latitude, pos.coords.longitude], PIN_ZOOM);
        placePin(pos.coords.latitude, pos.coords.longitude, true);
      },
      () => setMessage('Location access was blocked. Search or tap the map instead.'),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  return (
    <div className={styles.picker}>
      <div className={styles.searchRow}>
        <input
          id="location-search"
          className={styles.search}
          type="search"
          placeholder="Search your address or landmark"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (e.target.value.trim().length < 3) setResults([]);
          }}
          aria-label="Search address"
          autoComplete="off"
        />
        <button type="button" className={styles.locate} onClick={useMyLocation}>
          Use my location
        </button>
      </div>
      {(results.length > 0 || searching) && (
        <ul className={styles.results} role="listbox" aria-label="Address matches">
          {searching && <li className={styles.hint}>Searching…</li>}
          {results.map((p) => (
            <li key={`${p.lat},${p.lon}`}>
              <button type="button" onClick={() => choose(p)}>
                {p.label}
              </button>
            </li>
          ))}
        </ul>
      )}
      {message && <p className={styles.hint}>{message}</p>}
      <div ref={mapEl} className={styles.map} role="application" aria-label="Map. Tap to place your business pin; drag the pin to adjust." />
      <p className={styles.hint}>
        {latitude !== null && longitude !== null
          ? `Pin set at ${latitude.toFixed(5)}, ${longitude.toFixed(5)}. Drag it to adjust.`
          : 'Tap the map where your entrance is.'}
      </p>
    </div>
  );
}
