/**
 * Vessel data for employer screens. Everything goes through the signed-in
 * employer's own session, so RLS limits it to their organisation's vessels.
 */
import type { CrewSlot, PositionCode } from './positions';
import { supabase } from './supabase';

export type Vessel = {
  id: string;
  owner_org_id: string;
  name: string;
  type: string;
  length_m: number | null;
  build_year: number | null;
  homeport: string | null;
  max_crew: number | null;
  operation: string | null;
};

export type SavedSlot = CrewSlot & { id: string; vessel_id: string };

export type VesselJob = {
  id: string;
  title: string;
  role: string;
  status: string;
  vessel_id: string | null;
  crew_slot_id: string | null;
  applicants: number;
};

const VESSEL_COLUMNS = 'id, owner_org_id, name, type, length_m, build_year, homeport, max_crew, operation';

export async function myOrgIds(uid: string): Promise<string[]> {
  const { data } = await supabase.from('owner_org_members').select('org_id').eq('user_id', uid);
  return (data ?? []).map((m) => m.org_id);
}

/** The employer's company, created on first use (same as posting a first job). */
export async function ensureOwnerOrg(uid: string, displayName?: string | null): Promise<string | null> {
  const [existing] = await myOrgIds(uid);
  if (existing) return existing;
  const name = displayName?.trim();
  const { data, error } = await supabase.rpc('create_owner_org', {
    p_name: name ? `${name}'s Fleet` : 'My Fleet',
    p_type: 'owner',
  });
  if (error) {
    console.warn('create org failed', error.message);
    return null;
  }
  return data.id;
}

async function jobsWithCounts(filter: { orgIds?: string[]; vesselId?: string }): Promise<VesselJob[]> {
  let q = supabase.from('jobs').select('id, title, role, status, vessel_id, crew_slot_id').order('created_at', {
    ascending: false,
  });
  if (filter.vesselId) q = q.eq('vessel_id', filter.vesselId);
  else if (filter.orgIds) q = q.in('owner_org_id', filter.orgIds).not('vessel_id', 'is', null);
  const { data: jobs } = await q;
  const ids = (jobs ?? []).map((j) => j.id);
  const counts = new Map<string, number>();
  if (ids.length) {
    const { data: apps } = await supabase.from('applications').select('job_id').in('job_id', ids);
    (apps ?? []).forEach((a) => counts.set(a.job_id, (counts.get(a.job_id) ?? 0) + 1));
  }
  return (jobs ?? []).map((j) => ({ ...j, applicants: counts.get(j.id) ?? 0 }));
}

export type Fleet = { vessels: Vessel[]; slots: SavedSlot[]; jobs: VesselJob[] };

/** All of the employer's vessels with their crew requirements and vacancies. */
export async function loadFleet(uid: string): Promise<Fleet> {
  const orgIds = await myOrgIds(uid);
  if (!orgIds.length) return { vessels: [], slots: [], jobs: [] };
  const { data: vessels } = await supabase
    .from('vessels')
    .select(VESSEL_COLUMNS)
    .in('owner_org_id', orgIds)
    .order('created_at', { ascending: false });
  const vesselIds = (vessels ?? []).map((v) => v.id);
  const [{ data: slots }, jobs] = await Promise.all([
    vesselIds.length
      ? supabase.from('vessel_crew_slots').select('*').in('vessel_id', vesselIds)
      : Promise.resolve({ data: [] }),
    jobsWithCounts({ orgIds }),
  ]);
  return { vessels: (vessels ?? []) as Vessel[], slots: (slots ?? []) as SavedSlot[], jobs };
}

export type VesselDetail = {
  vessel: Vessel;
  slots: SavedSlot[];
  jobs: VesselJob[];
  position: { label: string | null; lat: number; lng: number } | null;
};

export async function loadVessel(id: string): Promise<VesselDetail | null> {
  const { data: vessel } = await supabase.from('vessels').select(VESSEL_COLUMNS).eq('id', id).maybeSingle();
  if (!vessel) return null;
  const [{ data: slots }, jobs, { data: position }] = await Promise.all([
    supabase.from('vessel_crew_slots').select('*').eq('vessel_id', id).order('created_at'),
    jobsWithCounts({ vesselId: id }),
    supabase.from('vessel_positions').select('label, lat, lng').eq('vessel_id', id).maybeSingle(),
  ]);
  return { vessel: vessel as Vessel, slots: (slots ?? []) as SavedSlot[], jobs, position: position ?? null };
}

/** True when a database error is the "crew exceeds capacity" rule. */
export const isCapacityError = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === '23514' || /exceed/i.test(e.message ?? ''));

/**
 * Saves the edited requirement list: removed lines are deleted first, then
 * changed lines updated (lowest totals first), then new lines added, so the
 * capacity rule is checked against the final numbers.
 */
export async function saveSlots(
  vesselId: string,
  draft: CrewSlot[],
  saved: SavedSlot[],
): Promise<{ error: { code?: string; message?: string } | null }> {
  const keep = new Set(draft.map((s) => s.id).filter(Boolean));
  const removed = saved.filter((s) => !keep.has(s.id)).map((s) => s.id);
  if (removed.length) {
    const { error } = await supabase.from('vessel_crew_slots').delete().in('id', removed);
    if (error) return { error };
  }
  const before = new Map(saved.map((s) => [s.id, s]));
  const changed = draft
    .filter((s) => s.id && before.has(s.id))
    .filter((s) => {
      const b = before.get(s.id!)!;
      return b.required !== s.required || b.onboard !== s.onboard || (b.custom_title ?? null) !== (s.custom_title ?? null);
    })
    .sort((a, b) => a.required - before.get(a.id!)!.required - (b.required - before.get(b.id!)!.required));
  for (const s of changed) {
    const { error } = await supabase
      .from('vessel_crew_slots')
      .update({ required: s.required, onboard: s.onboard, custom_title: s.position === 'other' ? s.custom_title : null })
      .eq('id', s.id!);
    if (error) return { error };
  }
  const added = draft.filter((s) => !s.id);
  if (added.length) {
    const { error } = await supabase.from('vessel_crew_slots').insert(
      added.map((s) => ({
        vessel_id: vesselId,
        position: s.position as PositionCode,
        custom_title: s.position === 'other' ? (s.custom_title ?? '').trim() : null,
        required: s.required,
        onboard: s.onboard,
      })),
    );
    if (error) return { error };
  }
  return { error: null };
}
