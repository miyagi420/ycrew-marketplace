import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

import type { MapPoint } from '@/lib/locations';

import { WEB_MAP_SUPPORTED, WebMap } from './web-map';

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

type MapStatus = 'loading' | 'ready' | 'failed';

// Web draws a real map (MapLibre + OpenFreeMap, no API key or billing).
// Native apps, and browsers where the map can't load, get the chart view.
export function VoyageMap({ points, selectedId, onSelect, height = 420, audience = 'crew' }: VoyageMapProps) {
  const sorted = useMemo(() => points.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng)), [points]);
  const [status, setStatus] = useState<MapStatus>('loading');

  if (WEB_MAP_SUPPORTED && status !== 'failed') {
    return (
      <LiveVoyageMap
        points={sorted}
        selectedId={selectedId}
        onSelect={onSelect}
        height={height}
        audience={audience}
        status={status}
        onStatus={setStatus}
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
      unavailable={status === 'failed'}
    />
  );
}

function LiveVoyageMap({
  points,
  selectedId,
  onSelect,
  height,
  audience,
  status,
  onStatus,
}: Required<Pick<VoyageMapProps, 'points' | 'height' | 'audience'>> &
  Pick<VoyageMapProps, 'selectedId' | 'onSelect'> & { status: MapStatus; onStatus: (s: MapStatus) => void }) {
  const { t } = useTranslation();
  const ready = status === 'ready';

  return (
    <View className="overflow-hidden rounded-[28px] border border-slate-200 bg-sky-100" style={{ height }}>
      <WebMap
        points={points}
        selectedId={selectedId}
        colors={kindColor}
        onSelect={onSelect}
        onReady={() => onStatus('ready')}
        onFailed={() => {
          console.warn('The map could not load (no WebGL or tiles unreachable). Showing the chart view instead.');
          onStatus('failed');
        }}
      />
      {!ready ? (
        <View className="absolute inset-0 items-center justify-center bg-sky-50/80" pointerEvents="none">
          <Text className="text-base text-slate-600">{t('map.loading')}</Text>
        </View>
      ) : null}
      {ready && !points.length ? <EmptyNotice audience={audience} /> : null}
      <View className="absolute left-0 right-0 top-4 items-center" pointerEvents="none">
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
            accessibilityRole="button"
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

function pointToX(lng: number, index: number) {
  if (!Number.isFinite(lng)) return 40 + index * 52;
  return Math.max(24, Math.min(340, ((lng + 180) / 360) * 360));
}

function pointToY(lat: number, index: number) {
  if (!Number.isFinite(lat)) return 80 + index * 42;
  return Math.max(70, Math.min(330, ((90 - lat) / 180) * 350));
}
