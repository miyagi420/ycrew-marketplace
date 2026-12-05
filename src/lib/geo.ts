/**
 * Pure coordinate helpers (no Supabase import, so they're unit-testable).
 *
 * A blank field means "no location". Never turn it into 0,0: that put every
 * job posted without coordinates in the Gulf of Guinea.
 */
export function parseLatLng(latText: string, lngText: string): { lat: number; lng: number } | null {
  const lat = parseCoordinate(latText);
  const lng = parseCoordinate(lngText);
  if (lat == null || lng == null) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

export function parseCoordinate(value: string): number | null {
  const text = value.trim();
  if (!text) return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}
