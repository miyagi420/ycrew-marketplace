import type { MapPoint } from '@/lib/locations';

// Native builds: no live map yet, so VoyageMap shows the chart view.
// The web build uses web-map.web.tsx (MapLibre + OpenFreeMap) instead.

export type WebMapProps = {
  points: MapPoint[];
  selectedId?: string;
  colors: Record<MapPoint['kind'], string>;
  onSelect?: (point: MapPoint) => void;
  onReady: () => void;
  onFailed: () => void;
};

export const WEB_MAP_SUPPORTED = false;

export function WebMap(_props: WebMapProps) {
  return null;
}
