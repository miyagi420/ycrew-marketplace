import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef, useState } from 'react';

import type { WebMapProps } from './web-map';

// Base map from OpenFreeMap (OpenStreetMap data): free, no API key, no billing.
// It draws coastlines and place names only. Every marker comes from positions
// saved in Supabase (coarsened to ~10 km); nothing here is live AIS tracking.
const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
const MED: [number, number] = [12.5, 39.5];

// Privacy: positions are only a ~10 km general area, so zoom stops well short
// of street level and nobody can drill into an exact spot.
const MAX_ZOOM = 12;

export const WEB_MAP_SUPPORTED = true;

export function WebMap({ points, selectedId, colors, onSelect, onReady, onFailed }: WebMapProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const [loaded, setLoaded] = useState(false);
  const callbacks = useRef({ onSelect, onReady, onFailed });
  callbacks.current = { onSelect, onReady, onFailed };

  useEffect(() => {
    if (!hostRef.current) return;
    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: hostRef.current,
        style: STYLE_URL,
        center: MED,
        zoom: 3,
        minZoom: 1,
        maxZoom: MAX_ZOOM,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        attributionControl: { compact: true },
      });
    } catch {
      // No WebGL (old browser, some privacy modes): use the chart view.
      callbacks.current.onFailed();
      return;
    }
    map.touchZoomRotate.disableRotation();
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');

    let didLoad = false;
    map.on('load', () => {
      didLoad = true;
      setLoaded(true);
      callbacks.current.onReady();
    });
    // Before the first load an error means the style or tiles can't be reached.
    // After it, a missing tile is transient and MapLibre retries on its own.
    map.on('error', () => {
      if (!didLoad) callbacks.current.onFailed();
    });
    mapRef.current = map;

    return () => {
      markersRef.current = [];
      mapRef.current = null;
      map.remove();
    };
  }, []);

  // Frame all markers whenever the set of positions changes.
  const frameKey = points.map((p) => `${p.id}:${p.lat}:${p.lng}`).join('|');
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded) return;
    if (points.length > 1) {
      const bounds = new maplibregl.LngLatBounds();
      points.forEach((p) => bounds.extend([p.lng, p.lat]));
      map.fitBounds(bounds, { padding: 60, maxZoom: 6, duration: 0 });
    } else if (points[0]) {
      map.jumpTo({ center: [points[0].lng, points[0].lat], zoom: 5 });
    } else {
      map.jumpTo({ center: MED, zoom: 3 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frameKey, loaded]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded) return;
    markersRef.current.forEach((m) => m.remove());
    markersRef.current = points.map((point) => {
      const selected = point.id === selectedId;
      const size = selected ? 30 : 24; // WCAG 2.2 minimum target size is 24px
      const el = document.createElement('button');
      el.type = 'button';
      el.title = point.title;
      el.setAttribute('aria-label', point.title);
      el.setAttribute('aria-pressed', String(selected));
      el.setAttribute('data-testid', 'map-marker');
      Object.assign(el.style, {
        width: `${size}px`,
        height: `${size}px`,
        padding: '0',
        borderRadius: '50%',
        border: '3px solid #ffffff',
        background: colors[point.kind],
        boxShadow: selected ? '0 0 0 4px rgba(22,43,58,0.25)' : '0 1px 4px rgba(0,0,0,0.35)',
        cursor: 'pointer',
      });
      el.addEventListener('click', (event) => {
        event.stopPropagation();
        callbacks.current.onSelect?.(point);
      });
      return new maplibregl.Marker({ element: el }).setLngLat([point.lng, point.lat]).addTo(map);
    });
  }, [colors, loaded, points, selectedId]);

  // Glide to the selected marker's general area, never closer than the cap.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded || !selectedId) return;
    const sel = points.find((p) => p.id === selectedId);
    if (!sel) return;
    map.easeTo({ center: [sel.lng, sel.lat], zoom: Math.max(map.getZoom(), 6), duration: 600 });
    // Only when the selection changes, not on every refresh of the points.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, selectedId]);

  return <div ref={hostRef} data-testid="voyage-map" style={{ width: '100%', height: '100%' }} />;
}
