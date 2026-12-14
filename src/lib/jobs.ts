/**
 * Job data for crew screens (board details and the job detail page). Reads
 * only what RLS lets crew see: open jobs, plus jobs they applied to.
 */
import { selectInBatches } from './batch';
import type { Database } from './database.types';
import { supabase } from './supabase';

type JobRow = Database['public']['Tables']['jobs']['Row'];

export type JobExtras = {
  contract_type: string | null;
  start_date: string | null;
  duration_days: number | null;
  requires_cert_types: string[];
  location: string | null;
  vessel: string | null;
  vessel_type: string | null;
  vessel_operation: string | null;
  employer: string | null;
};

export type JobDetail = JobRow & {
  location: string | null;
  vesselInfo: {
    name: string;
    type: string;
    length_m: number | null;
    flag_state: string | null;
    operation: string | null;
  } | null;
  employer: string | null;
};

/** Employer display names by job id (only for jobs the caller may see). */
export async function employerNames(jobIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!jobIds.length) return out;
  const { data } = await supabase.rpc('job_employer_names', { p_jobs: jobIds });
  (data ?? []).forEach((r) => out.set(r.job_id, r.employer));
  return out;
}

/** Extra fields used by the board's search, filters and cards. */
export async function loadJobExtras(jobIds: string[]): Promise<Map<string, JobExtras>> {
  const out = new Map<string, JobExtras>();
  if (!jobIds.length) return out;
  const [jobs, names] = await Promise.all([
    selectInBatches(jobIds, (ids) =>
      supabase
        .from('jobs')
        .select('id, contract_type, start_date, duration_days, requires_cert_types, vessel_id, job_locations(label)')
        .in('id', ids),
    ),
    employerNames(jobIds),
  ]);
  const rows = jobs as unknown as (Pick<
    JobRow,
    'id' | 'contract_type' | 'start_date' | 'duration_days' | 'requires_cert_types' | 'vessel_id'
  > & { job_locations: { label: string } | { label: string }[] | null })[];

  const vesselIds = rows.map((r) => r.vessel_id).filter((v): v is string => !!v);
  const vessels = new Map<string, { name: string; type: string; operation: string | null }>();
  const vesselRows = await selectInBatches(vesselIds, (ids) =>
    supabase.from('vessels').select('id, name, type, operation').in('id', ids),
  );
  vesselRows.forEach((v) => vessels.set(v.id, { name: v.name, type: v.type, operation: v.operation }));

  for (const r of rows) {
    const loc = Array.isArray(r.job_locations) ? r.job_locations[0] : r.job_locations;
    out.set(r.id, {
      contract_type: r.contract_type,
      start_date: r.start_date,
      duration_days: r.duration_days,
      requires_cert_types: r.requires_cert_types ?? [],
      location: loc?.label ?? null,
      vessel: r.vessel_id ? (vessels.get(r.vessel_id)?.name ?? null) : null,
      vessel_type: r.vessel_id ? (vessels.get(r.vessel_id)?.type ?? null) : null,
      vessel_operation: r.vessel_id ? (vessels.get(r.vessel_id)?.operation ?? null) : null,
      employer: names.get(r.id) ?? null,
    });
  }
  return out;
}

export async function loadJobDetail(id: string): Promise<JobDetail | null> {
  const { data: job } = await supabase
    .from('jobs')
    .select('*, job_locations(label)')
    .eq('id', id)
    .maybeSingle();
  if (!job) return null;
  const row = job as unknown as JobRow & { job_locations: { label: string } | { label: string }[] | null };
  const loc = Array.isArray(row.job_locations) ? row.job_locations[0] : row.job_locations;

  const [vessel, names] = await Promise.all([
    row.vessel_id
      ? supabase.from('vessels').select('name, type, length_m, flag_state, operation').eq('id', row.vessel_id).maybeSingle()
      : Promise.resolve({ data: null }),
    employerNames([id]),
  ]);
  const { job_locations: _omit, ...rest } = row;
  return {
    ...rest,
    location: loc?.label ?? null,
    vesselInfo: vessel.data ?? null,
    employer: names.get(id) ?? null,
  };
}
