import { parseLatLng } from './geo';
import { areaOf } from './areas';
import { PORTS } from './ports';
import { supabase } from './supabase';

export type MapPointKind = 'job' | 'vessel' | 'crew';

export type MapPoint = {
  id: string;
  kind: MapPointKind;
  title: string;
  subtitle?: string;
  lat: number;
  lng: number;
  status?: string;
  updatedAt?: string;
  /** Country, for the map's area filter. */
  area?: string | null;
  /** Port or place name as stored. */
  place?: string | null;
};

export type LocationDraft = {
  label: string;
  lat: number;
  lng: number;
  country?: string;
};

// ---------------------------------------------------------------------------
// Privacy / GDPR: we never store or display exact coordinates for shared
// locations. Both crew positions (personal data) and owner ports are reduced
// to a coarse "general area" grid so the map shows roughly where someone is,
// not precisely. Rounding happens BOTH at storage (data minimisation — the
// exact value never reaches the database) and at display (defence in depth for
// any data stored before this rule). ~0.1° ≈ 11 km.
// ---------------------------------------------------------------------------
export const GENERAL_AREA_GRID = 0.1;

export function toGeneralArea(lat: number, lng: number): { lat: number; lng: number } {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return { lat, lng };
  const snap = (v: number) => Number((Math.round(v / GENERAL_AREA_GRID) * GENERAL_AREA_GRID).toFixed(4));
  return { lat: snap(lat), lng: snap(lng) };
}

/**
 * A map location from the form, or null when there are no valid coordinates.
 * We never invent a position: a job or crew member without coordinates simply
 * isn't on the map (they still appear in lists).
 */
export function buildLocationDraft(label: string, latText: string, lngText: string): LocationDraft | null {
  const coords = parseLatLng(latText, lngText);
  if (!coords) return null;
  return { label: label.trim() || 'Shared position', ...coords };
}

export async function fetchJobLocationPoints() {
  const { data } = await supabase
    .from('job_locations')
    .select('job_id, label, country, lat, lng, updated_at, job:jobs(title, role, status)')
    .order('updated_at', { ascending: false });

  return ((data ?? []) as any[]).map<MapPoint>((row) => {
    const area = toGeneralArea(row.lat, row.lng);
    return {
      id: row.job_id,
      kind: 'job',
      title: row.job?.title ?? row.label,
      subtitle: row.job?.role ?? row.label,
      lat: area.lat,
      lng: area.lng,
      status: row.job?.status,
      updatedAt: row.updated_at,
      area: areaOf(row, PORTS),
      place: row.label,
    };
  });
}

export async function fetchVesselPositionPoints() {
  const { data } = await supabase
    .from('vessel_positions')
    .select('vessel_id, job_id, label, lat, lng, speed_knots, heading, source, observed_at')
    .order('observed_at', { ascending: false });

  return ((data ?? []) as any[]).map<MapPoint>((row) => {
    const area = toGeneralArea(row.lat, row.lng);
    return {
      id: row.vessel_id,
      kind: 'vessel',
      title: row.label ?? 'Vessel position',
      subtitle: row.speed_knots != null ? `${row.speed_knots} kn` : row.source,
      lat: area.lat,
      lng: area.lng,
      updatedAt: row.observed_at,
      area: areaOf(row, PORTS),
      place: row.label,
    };
  });
}

export async function fetchCrewLocationPoints() {
  const { data } = await supabase
    .from('crew_locations')
    .select('crew_user_id, label, country, lat, lng, updated_at')
    .order('updated_at', { ascending: false });
  const rows = data ?? [];
  if (!rows.length) return [];

  // Sharing a location shows a name and position, not the whole profile.
  const { data: cards } = await supabase.rpc('shared_crew_cards', { p_crew: rows.map((r) => r.crew_user_id) });
  const cardOf = new Map((cards ?? []).map((c) => [c.user_id, c]));

  return rows.map<MapPoint>((row) => {
    const area = toGeneralArea(row.lat, row.lng);
    const card = cardOf.get(row.crew_user_id);
    return {
      id: row.crew_user_id,
      kind: 'crew',
      title: card?.name || 'Available crew',
      subtitle: card?.primary_role || row.label,
      lat: area.lat,
      lng: area.lng,
      updatedAt: row.updated_at,
      area: areaOf(row, PORTS),
      place: row.label,
    };
  });
}

export async function upsertJobLocation(jobId: string, location: LocationDraft) {
  const area = toGeneralArea(location.lat, location.lng);
  await supabase.from('job_locations').upsert({
    job_id: jobId,
    label: location.label,
    country: location.country ?? null,
    lat: area.lat,
    lng: area.lng,
    source: 'owner-entry',
  } as any);
}

export async function upsertCrewLocation(crewUserId: string, location: LocationDraft, shareWithOwners: boolean) {
  const area = toGeneralArea(location.lat, location.lng);
  return supabase.from('crew_locations').upsert({
    crew_user_id: crewUserId,
    label: location.label,
    country: location.country ?? null,
    lat: area.lat,
    lng: area.lng,
    share_with_owners: shareWithOwners,
  } as any);
}

/** "Remove location": the crew member no longer appears anywhere on the map. */
export async function removeCrewLocation(crewUserId: string) {
  return supabase.from('crew_locations').delete().eq('crew_user_id', crewUserId);
}

/** The vessel's own location (shown to crew on the map only while it has an open vacancy). */
export async function upsertVesselPosition(vesselId: string, location: LocationDraft) {
  return supabase.from('vessel_positions').upsert({
    vessel_id: vesselId,
    label: location.label,
    lat: location.lat,
    lng: location.lng,
    source: 'manual',
    observed_at: new Date().toISOString(),
  } as any);
}
