/**
 * Match service — calls the `match-crew-to-job` Edge Function (#8) and falls
 * back to the shared client-side scorer if the function is unreachable, so the
 * app keeps working offline / before the function is deployed.
 */
import { selectInBatches } from './batch';
import {
  calculateMatchScore,
  type CrewForMatch,
  type JobForMatch,
} from './matching';
import { USE_MATCH_EDGE_FUNCTIONS } from './env';
import { supabase } from './supabase';
import { readAllPages } from '../../supabase/functions/_shared/read-all';

export type RankedJob = {
  id: string;
  title: string;
  role: string;
  day_rate: number | null;
  currency: string;
  score: number;
  reasons: string[];
};

export type Candidate = {
  applicationId: string;
  userId: string;
  name: string;
  role: string;
  score: number;
  reasons: string[];
  appliedStatus: string | null;
};

export async function getRankedJobsForCrew(uid: string): Promise<RankedJob[]> {
  if (USE_MATCH_EDGE_FUNCTIONS) {
    const { data, error } = await supabase.functions.invoke(
      'match-crew-to-job',
      {
        body: { crew_user_id: uid },
      },
    );
    if (!error && data?.jobs) {
      return (
        data.jobs as {
          job_id: string;
          title: string;
          role: string;
          day_rate: number | null;
          currency: string;
          score: number;
          reasons: string[];
        }[]
      ).map((j) => ({
        id: j.job_id,
        title: j.title,
        role: j.role,
        day_rate: j.day_rate,
        currency: j.currency,
        score: j.score,
        reasons: j.reasons,
      }));
    }
  }
  return rankJobsClient(uid);
}

/**
 * Ranked APPLICANTS for a job (hiring org only — enforced server-side).
 * Ranking the whole crew database is intentionally not offered: see the
 * match-crew-to-job Edge Function header (S5 / MLC Reg 1.4).
 */
export async function getCandidatesForJob(jobId: string): Promise<Candidate[]> {
  const { data: apps, error: appsError } = await readAllPages((afterId, limit) =>
    supabase
      .from('applications')
      .select('id, crew_user_id, status')
      .eq('job_id', jobId)
      .gt('id', afterId)
      .order('id')
      .limit(limit),
  );
  if (appsError) console.warn('reading applications failed', appsError.message);
  const appMap = new Map(
    apps.map((a) => [a.crew_user_id, { id: a.id, status: a.status as string }]),
  );
  if (!appMap.size) return [];

  if (USE_MATCH_EDGE_FUNCTIONS) {
    const { data, error } = await supabase.functions.invoke(
      'match-crew-to-job',
      {
        body: { job_id: jobId },
      },
    );
    if (!error && data?.candidates) {
      return (
        data.candidates as {
          crew_user_id: string;
          name: string;
          role: string | null;
          score: number;
          reasons: string[];
        }[]
      )
        .filter((c) => appMap.has(c.crew_user_id))
        .map((c) => ({
          applicationId: appMap.get(c.crew_user_id)!.id,
          userId: c.crew_user_id,
          name: c.name || 'Crew member',
          role: c.role || '—',
          score: c.score,
          reasons: c.reasons,
          appliedStatus: appMap.get(c.crew_user_id)!.status,
        }));
    }
  }
  return rankCandidatesClient(jobId, appMap);
}

// --- Client-side fallbacks (use the same shared scorer) ---

async function vesselTypeMap(
  vesselIds: string[],
): Promise<Map<string, string | null>> {
  const map = new Map<string, string | null>();
  const vessels = await selectInBatches(vesselIds.filter(Boolean), (ids) =>
    supabase.from('vessels').select('id, type').in('id', ids),
  );
  vessels.forEach((v) => map.set(v.id, v.type));
  return map;
}

async function rankJobsClient(uid: string): Promise<RankedJob[]> {
  const [{ data: profile }, { data: jobs, error: jobsError }] = await Promise.all([
    supabase
      .from('crew_profiles')
      .select('*, certifications(type)')
      .eq('user_id', uid)
      .maybeSingle(),
    readAllPages((afterId, limit) =>
      supabase
        .from('jobs')
        .select('*')
        .eq('status', 'OPEN')
        .gt('id', afterId)
        .order('id')
        .limit(limit),
    ),
  ]);
  if (jobsError) console.warn('reading open jobs failed', jobsError.message);
  const vmap = await vesselTypeMap(
    jobs.map((j) => j.vessel_id).filter((v): v is string => !!v),
  );
  const crew = (profile ?? {}) as unknown as CrewForMatch;
  return jobs
    .map((j) => {
      const forMatch: JobForMatch = {
        role: j.role,
        requires_cert_types: j.requires_cert_types,
        min_exp_months: j.min_exp_months,
        start_date: j.start_date,
        itinerary: j.itinerary,
        vessel: j.vessel_id ? { type: vmap.get(j.vessel_id) ?? null } : null,
      };
      const { score, reasons } = calculateMatchScore(crew, forMatch);
      return {
        id: j.id,
        title: j.title,
        role: j.role,
        day_rate: j.day_rate,
        currency: j.currency,
        score,
        reasons,
      };
    })
    .sort((a, b) => b.score - a.score);
}

async function rankCandidatesClient(
  jobId: string,
  appMap: Map<string, { id: string; status: string }>,
): Promise<Candidate[]> {
  const { data: job } = await supabase
    .from('jobs')
    .select('*')
    .eq('id', jobId)
    .maybeSingle();
  if (!job) return [];
  const vmap = await vesselTypeMap(job.vessel_id ? [job.vessel_id] : []);
  const forMatch: JobForMatch = {
    role: job.role,
    requires_cert_types: job.requires_cert_types,
    min_exp_months: job.min_exp_months,
    start_date: job.start_date,
    itinerary: job.itinerary,
    vessel: job.vessel_id ? { type: vmap.get(job.vessel_id) ?? null } : null,
  };
  const crews = await selectInBatches([...appMap.keys()], (ids) =>
    supabase
      .from('crew_profiles')
      .select('*, certifications(type)')
      .in('user_id', ids),
  );
  return crews
    .filter((c) => appMap.has(c.user_id))
    .map((c) => {
      const { score, reasons } = calculateMatchScore(
        c as unknown as CrewForMatch,
        forMatch,
      );
      const app = appMap.get(c.user_id)!;
      return {
        applicationId: app.id,
        userId: c.user_id,
        name: c.name || 'Crew member',
        role: c.primary_role || '—',
        score,
        reasons,
        appliedStatus: app.status,
      };
    })
    .sort((a, b) => b.score - a.score);
}
