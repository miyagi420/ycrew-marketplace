// Supabase Edge Function: match-crew-to-job (#8, hardened in Phase 0 / S5)
//
// POST { job_id }       -> ranked APPLICANTS for that job (caller must be a
//                          member of the job's hiring org); upserts matches.
// POST { crew_user_id } -> ranked OPEN jobs for that crew (caller must BE
//                          that crew member).
//
// The service role is used only after the caller's JWT has been verified and
// their right to the specific resource checked. Ranking the whole crew
// database for an employer is deliberately not offered: it leaked profiles
// (S5) and would read as a recruitment "recommendation" (MLC Reg 1.4 risk).
// Employer-run crew search is a separate, consent-aware Phase 2 feature.
//
// Deterministic scoring is the shared source of truth in ../_shared/score.ts.
import { createClient } from 'jsr:@supabase/supabase-js@2';

import { readAllPages, readInBatches } from '../_shared/read-all.ts';
import { calculateMatchScore, type CrewForMatch, type JobForMatch } from '../_shared/score.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });

/**
 * The rows of a read, or an exception that ends in a generic 500. An ignored
 * error would look like "no applicants"; a 500 makes the app use its own
 * fallback (src/lib/match-service.ts).
 */
const rowsOf = <T>(what: string, { data, error }: { data: T; error: { message: string } | null }): T => {
  if (error) throw new Error(`reading ${what} failed: ${error.message}`);
  return data;
};

type JobRow = {
  id: string;
  owner_org_id: string;
  vessel_id: string | null;
  title: string;
  role: string;
  requires_cert_types: string[];
  min_exp_months: number | null;
  start_date: string;
  itinerary: string | null;
  day_rate: number | null;
  currency: string;
};

const toJobForMatch = (j: JobRow, vesselType: string | null): JobForMatch => ({
  role: j.role,
  requires_cert_types: j.requires_cert_types,
  min_exp_months: j.min_exp_months,
  start_date: j.start_date,
  itinerary: j.itinerary,
  vessel: { type: vesselType },
});

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);

  try {
    const url = Deno.env.get('SUPABASE_URL')!;

    // 1. Identify the caller from their own JWT (the anon key is not a user).
    const userClient = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    });
    const {
      data: { user },
    } = await userClient.auth.getUser();
    if (!user) return json({ error: 'unauthorized' }, 401);
    const uid = user.id;

    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { job_id, crew_user_id } = await req.json().catch(() => ({}));

    const vesselTypes = async (ids: (string | null)[]) => {
      const wanted = ids.filter((v): v is string => Boolean(v));
      const vessels = rowsOf(
        'vessels',
        await readInBatches<{ id: string; type: string | null }>(wanted, (batch) =>
          admin.from('vessels').select('id, type').in('id', batch),
        ),
      );
      return new Map(vessels.map((v) => [v.id, v.type]));
    };

    // ---- Applicants for a job (hiring org only) ----
    if (job_id) {
      const { data: job, error: jobError } = await admin
        .from('jobs')
        .select('*')
        .eq('id', job_id)
        .maybeSingle<JobRow>();
      // A failed check refuses like any other, it is only logged.
      if (jobError) console.error('reading job failed', jobError.message);
      // Same answer for "missing" and "not yours", so job ids cannot be probed.
      if (!job) return json({ error: 'forbidden' }, 403);
      const { data: membership, error: membershipError } = await admin
        .from('owner_org_members')
        .select('user_id')
        .eq('org_id', job.owner_org_id)
        .eq('user_id', uid)
        .maybeSingle();
      if (membershipError) console.error('reading membership failed', membershipError.message);
      if (!membership) return json({ error: 'forbidden' }, 403);

      const apps = rowsOf(
        'applications',
        await readAllPages<{ id: string; crew_user_id: string }>((afterId, limit) =>
          admin
            .from('applications')
            .select('id, crew_user_id')
            .eq('job_id', job_id)
            .gt('id', afterId)
            .order('id')
            .limit(limit),
        ),
      );
      const applicantIds = apps.map((a) => a.crew_user_id);
      if (!applicantIds.length) return json({ candidates: [] });

      const forMatch = toJobForMatch(job, (await vesselTypes([job.vessel_id])).get(job.vessel_id ?? '') ?? null);
      const crews = rowsOf(
        'applicant profiles',
        await readInBatches<CrewForMatch & { user_id: string; name: string; primary_role: string }>(
          applicantIds,
          (batch) => admin.from('crew_profiles').select('*, certifications(type)').in('user_id', batch),
        ),
      );

      const ranked = crews
        .map((c) => {
          const { score, reasons } = calculateMatchScore(c, forMatch);
          return { crew_user_id: c.user_id, name: c.name, role: c.primary_role, score, reasons };
        })
        .sort((a, b) => b.score - a.score);

      if (ranked.length) {
        const { error } = await admin.from('matches').upsert(
          ranked.map((r) => ({ job_id, crew_user_id: r.crew_user_id, score: r.score, reasons: r.reasons })),
          { onConflict: 'job_id,crew_user_id' },
        );
        // The ranking itself is complete, so the employer still gets it.
        if (error) console.error('saving matches failed', error.message);
      }
      return json({ candidates: ranked });
    }

    // ---- Jobs for a crew member (themselves only) ----
    if (crew_user_id) {
      if (crew_user_id !== uid) return json({ error: 'forbidden' }, 403);
      const crew = rowsOf(
        'crew profile',
        await admin.from('crew_profiles').select('*, certifications(type)').eq('user_id', uid).maybeSingle(),
      );
      if (!crew) return json({ error: 'crew profile not found' }, 404);

      const jobs = rowsOf(
        'open jobs',
        await readAllPages<JobRow>((afterId, limit) =>
          admin.from('jobs').select('*').eq('status', 'OPEN').gt('id', afterId).order('id').limit(limit),
        ),
      );
      const types = await vesselTypes(jobs.map((j) => j.vessel_id));
      const ranked = jobs
        .map((j) => {
          const { score, reasons } = calculateMatchScore(
            crew as CrewForMatch,
            toJobForMatch(j, types.get(j.vessel_id ?? '') ?? null),
          );
          return {
            job_id: j.id,
            title: j.title,
            role: j.role,
            day_rate: j.day_rate,
            currency: j.currency,
            score,
            reasons,
          };
        })
        .sort((a, b) => b.score - a.score);
      return json({ jobs: ranked });
    }

    return json({ error: 'provide job_id or crew_user_id' }, 400);
  } catch (e) {
    console.error('match-crew-to-job failed', e);
    return json({ error: 'internal error' }, 500);
  }
});
