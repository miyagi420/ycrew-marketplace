import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, Text, View } from 'react-native';

import { GOOGLE_MAPS_API_KEY } from '@/lib/env';
import type { MapPoint } from '@/lib/locations';

type VoyageMapProps = {
  points: MapPoint[];
  selectedId?: string;
  onSelect?: (point: MapPoint) => void;
  height?: number;
  audience?: 'crew' | 'owner';
};

const kindColor = {
  job: '#E66E3A',
  vessel: '#0F766E',
  crew: '#365486',
} as const;

const mapStyle = [
  { featureType: 'water', stylers: [{ color: '#CFE8EF' }] },
  { featureType: 'landscape', stylers: [{ color: '#F9F6EF' }] },
  { featureType: 'administrative', elementType: 'labels.text.fill', stylers: [{ color: '#4C6174' }] },
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'road', stylers: [{ visibility: 'off' }] },
];

declare global {
  interface Window {
    google?: any;
    __yachtlyGoogleMapsLoading?: Promise<void>;
    gm_authFailure?: () => void;
  }
}

// Google Maps renders base-map tiles only. Every marker comes from positions
// saved in Supabase (coarsened to ~10 km); nothing here is live AIS tracking.
// Web only: the native apps always use the chart view below.
const GOOGLE_ENABLED = Platform.OS === 'web' && GOOGLE_MAPS_API_KEY.length > 0;

type GoogleStatus = 'off' | 'loading' | 'ready' | 'failed';

// Set when Google rejects the key or the project (see watchGoogleMapsErrors).
// The loaded script stays unusable until a page reload, so remember it for
// every map on the page.
let googleMapsFailed = false;
const failureListeners = new Set<() => void>();

function useGoogleMaps(): GoogleStatus {
  const [status, setStatus] = useState<GoogleStatus>(() => {
    if (!GOOGLE_ENABLED) return 'off';
    if (googleMapsFailed) return 'failed';
    return typeof window !== 'undefined' && window.google?.maps ? 'ready' : 'loading';
  });

  useEffect(() => {
    if (!GOOGLE_ENABLED) return;
    let mounted = true;
    const onFailure = () => {
      if (mounted) setStatus('failed');
    };
    failureListeners.add(onFailure);
    if (googleMapsFailed) {
      setStatus('failed');
    } else {
      loadGoogleMaps().then(
        () => {
          if (mounted) setStatus(googleMapsFailed ? 'failed' : 'ready');
        },
        () => {
          if (mounted) setStatus('failed');
        },
      );
    }
    return () => {
      mounted = false;
      failureListeners.delete(onFailure);
    };
  }, []);

  return status;
}

export function VoyageMap({ points, selectedId, onSelect, height = 420, audience = 'crew' }: VoyageMapProps) {
  const sorted = useMemo(() => points.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng)), [points]);
  const google = useGoogleMaps();

  if (google === 'loading' || google === 'ready') {
    return (
      <GoogleVoyageMap
        points={sorted}
        selectedId={selectedId}
        onSelect={onSelect}
        height={height}
        audience={audience}
        ready={google === 'ready'}
      />
    );
  }

  return (
    <FallbackVoyageMap
      points={sorted}
      selectedId={selectedId}
      onSelect={onSelect}
      height={height}
      audience={audience}
      unavailable={google === 'failed'}
    />
  );
}

function GoogleVoyageMap({
  points,
  selectedId,
  onSelect,
  height,
  audience,
  ready,
}: Required<Pick<VoyageMapProps, 'points' | 'height' | 'audience'>> &
  Pick<VoyageMapProps, 'selectedId' | 'onSelect'> & { ready: boolean }) {
  const { t } = useTranslation();
  const hostRef = useRef<HTMLElement | null>(null);
  const mapRef = useRef<any>(null);
  const markersRef = useRef<any[]>([]);

  useEffect(() => {
    if (!ready || !hostRef.current || !window.google) return;

    if (!mapRef.current) {
      mapRef.current = new window.google.maps.Map(hostRef.current, {
        center: centerOf(points),
        zoom: points.length > 1 ? 3 : 5,
        disableDefaultUI: true,
        zoomControl: true,
        // Privacy: positions are only a ~10 km general area, so cap zoom well
        // short of street level — no one can drill into an exact spot.
        maxZoom: 12,
        minZoom: 2,
        styles: mapStyle,
      });
    }

    markersRef.current.forEach((marker) => marker.setMap(null));
    markersRef.current = points.map((point) => {
      const marker = new window.google.maps.Marker({
        map: mapRef.current,
        position: { lat: point.lat, lng: point.lng },
        title: point.title,
        icon: markerIcon(kindColor[point.kind], point.id === selectedId),
      });
      marker.addListener('click', () => onSelect?.(point));
      return marker;
    });

    if (points.length > 1) {
      const bounds = new window.google.maps.LatLngBounds();
      points.forEach((point) => bounds.extend({ lat: point.lat, lng: point.lng }));
      mapRef.current.fitBounds(bounds, 60);
    } else if (points[0]) {
      mapRef.current.setCenter({ lat: points[0].lat, lng: points[0].lng });
    }
  }, [onSelect, points, ready, selectedId]);

  // When a marker is tapped (or selection changes), glide the map to that
  // user's general area — close enough to see the region, never the exact spot.
  useEffect(() => {
    if (!ready || !mapRef.current || !selectedId) return;
    const sel = points.find((p) => p.id === selectedId);
    if (!sel || !Number.isFinite(sel.lat) || !Number.isFinite(sel.lng)) return;
    mapRef.current.panTo({ lat: sel.lat, lng: sel.lng });
    const z = mapRef.current.getZoom?.() ?? 0;
    if (z < 8) mapRef.current.setZoom(9);
  }, [ready, selectedId, points]);

  return (
    <View className="overflow-hidden rounded-[28px] border border-slate-200 bg-sky-100" style={{ height }}>
      <View ref={hostRef as any} className="h-full w-full" />
      {!ready ? (
        <View className="absolute inset-0 items-center justify-center bg-sky-50/80">
          <Text className="text-base text-slate-600">{t('map.loading')}</Text>
        </View>
      ) : null}
      {ready && !points.length ? <EmptyNotice audience={audience} /> : null}
      <View className="absolute left-0 right-0 top-20 items-center" pointerEvents="none">
        <View className="rounded-full bg-white/90 px-3 py-1 shadow-sm">
          <Text className="text-xs text-[#5C6E7A]">{t('common.approxLocation')}</Text>
        </View>
      </View>
    </View>
  );
}

function FallbackVoyageMap({
  points,
  selectedId,
  onSelect,
  height,
  audience = 'crew',
  unavailable,
}: VoyageMapProps & { height: number; unavailable: boolean }) {
  const { t } = useTranslation();

  return (
    <View className="overflow-hidden rounded-[28px] bg-[#D8EEF2]" style={{ height }}>
      <View className="absolute -left-20 top-12 h-44 w-80 rotate-[-14deg] rounded-full bg-[#FAF7EF]" />
      <View className="absolute right-[-42px] top-4 h-64 w-72 rotate-[18deg] rounded-full bg-[#FAF7EF]" />
      <View className="absolute bottom-4 left-20 h-56 w-80 rotate-[12deg] rounded-full bg-[#FAF7EF]" />
      <View className="absolute left-0 top-0 h-full w-full opacity-70">
        <View className="absolute left-48 top-10 h-1 w-72 rotate-[38deg] bg-teal-700" />
        <View className="absolute left-20 top-44 h-1 w-96 rotate-[-12deg] bg-teal-700" />
        <View className="absolute left-52 top-64 h-1 w-80 rotate-[-28deg] bg-teal-700" />
      </View>
      <Text className="absolute left-12 top-40 text-3xl font-semibold text-[#365486]/70">ATLANTIC</Text>
      <Text className="absolute bottom-16 right-10 text-2xl font-semibold text-[#365486]/70">MED SEA</Text>

      {points.map((point, index) => {
        const x = pointToX(point.lng, index);
        const y = pointToY(point.lat, index);
        const selected = selectedId === point.id || (!selectedId && index === 0);
        return (
          <Pressable
            key={`${point.kind}-${point.id}`}
            onPress={() => onSelect?.(point)}
            className={`absolute items-center justify-center rounded-2xl border-2 border-white ${
              selected ? 'h-16 w-16' : 'h-12 w-12'
            }`}
            style={{ left: x, top: y, backgroundColor: kindColor[point.kind] }}>
            <Text className="text-lg font-semibold text-white">{point.kind === 'crew' ? 'C' : point.kind === 'vessel' ? 'V' : index + 1}</Text>
          </Pressable>
        );
      })}

      <View className="absolute left-5 top-5 rounded-full bg-white/90 px-4 py-2 shadow">
        <Text className="text-sm font-semibold text-[#162B3A]">
          {unavailable ? t('map.unavailable') : t('map.chartView')}
        </Text>
      </View>
      {!points.length ? <EmptyNotice audience={audience} /> : null}
    </View>
  );
}

function EmptyNotice({ audience }: { audience: 'crew' | 'owner' }) {
  const { t } = useTranslation();
  return (
    <View className="absolute inset-0 items-center justify-center" pointerEvents="none">
      <View className="rounded-full bg-white/90 px-4 py-2 shadow-sm">
        <Text className="text-sm text-[#5C6E7A]">{t(audience === 'owner' ? 'map.emptyOwner' : 'map.emptyCrew')}</Text>
      </View>
    </View>
  );
}

function markGoogleFailed(reason: string) {
  if (googleMapsFailed) return;
  googleMapsFailed = true;
  console.warn(
    `Google Maps is unavailable (${reason}). Showing the chart view instead. ` +
      'Check the key restrictions, that Maps JavaScript API is enabled and that billing is on: see docs/GOOGLE_SETUP.md.',
  );
  failureListeners.forEach((notify) => notify());
}

// Google reports key problems two ways: window.gm_authFailure (invalid key,
// referrer not allowed) and, for everything else (billing off, API not
// enabled), only a console error "Google Maps JavaScript API error: <Code>".
// In both cases it then draws its own "can't load Google Maps correctly" box,
// so catch both and switch to the chart view. The console wrapper only
// inspects messages; it always forwards them unchanged.
let watchingGoogleErrors = false;
function watchGoogleMapsErrors() {
  if (watchingGoogleErrors) return;
  watchingGoogleErrors = true;
  window.gm_authFailure = () => markGoogleFailed('key rejected');
  const original = console.error;
  console.error = (...args: unknown[]) => {
    const first = typeof args[0] === 'string' ? args[0] : '';
    const match = /Google Maps JavaScript API error: (\w+)/.exec(first);
    if (match) markGoogleFailed(match[1]);
    original.apply(console, args as []);
  };
}

function loadGoogleMaps() {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.google?.maps) return Promise.resolve();
  if (window.__yachtlyGoogleMapsLoading) return window.__yachtlyGoogleMapsLoading;

  watchGoogleMapsErrors();

  window.__yachtlyGoogleMapsLoading = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const fail = (message: string) => {
      // Let a later mount try again (e.g. after a network blip).
      window.__yachtlyGoogleMapsLoading = undefined;
      script.remove();
      reject(new Error(message));
    };
    // NOTE: do NOT add &loading=async here without migrating to the
    // google.maps.importLibrary() bootstrap. With this onload-based readiness,
    // loading=async destabilises the map mount and blanks the crew board.
    // The only thing it silenced was a cosmetic console performance warning.
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(GOOGLE_MAPS_API_KEY)}`;
    script.async = true;
    script.defer = true;
    script.onload = () => (window.google?.maps ? resolve() : fail('Google Maps loaded without google.maps'));
    script.onerror = () => fail('Google Maps failed to load');
    document.head.appendChild(script);
  });

  return window.__yachtlyGoogleMapsLoading;
}

function centerOf(points: MapPoint[]) {
  if (!points.length) return { lat: 39.5, lng: 12.5 };
  return {
    lat: points.reduce((sum, p) => sum + p.lat, 0) / points.length,
    lng: points.reduce((sum, p) => sum + p.lng, 0) / points.length,
  };
}

function markerIcon(color: string, selected: boolean) {
  const scale = selected ? 1.15 : 1;
  return {
    path: 'M12 2C8.1 2 5 5.1 5 9c0 5.2 7 13 7 13s7-7.8 7-13c0-3.9-3.1-7-7-7zm0 9.5A2.5 2.5 0 1 1 12 6a2.5 2.5 0 0 1 0 5.5z',
    fillColor: color,
    fillOpacity: 1,
    strokeColor: '#ffffff',
    strokeWeight: 2,
    scale,
    anchor: new window.google.maps.Point(12, 22),
  };
}

function pointToX(lng: number, index: number) {
  if (!Number.isFinite(lng)) return 40 + index * 52;
  return Math.max(24, Math.min(340, ((lng + 180) / 360) * 360));
}

function pointToY(lat: number, index: number) {
  if (!Number.isFinite(lat)) return 80 + index * 42;
  return Math.max(70, Math.min(330, ((90 - lat) / 180) * 350));
}
