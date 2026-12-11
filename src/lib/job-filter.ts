/**
 * Crew-side search and filters for the job board. Pure, so it is unit-tested.
 * This filters jobs for a crew member; it never ranks crew for an employer.
 */

// Kept local (same rule as src/lib/areas.ts) so Node's test runner can load this file directly.
const countryOf = (label: string | null | undefined) => (label ?? '').split(',').pop()?.trim().toLowerCase() || '';

// Kept local (not imported from ./dates) so Node's test runner can load this file directly.
const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

export type ContractType = 'DAY' | 'SEASONAL' | 'PERMANENT';

export type JobFilters = {
  query: string;
  contract: ContractType | null;
  /** Only jobs starting within this many days from today. */
  startWithinDays: number | null;
  /** Only jobs paying at least this day rate. */
  minDayRate: number | null;
  /** Only jobs whose required certificates the crew member holds. */
  qualifiedOnly: boolean;
  /** Only this position (the job title stored in jobs.role, e.g. "Deckhand"). */
  position: string | null;
  /** Only jobs on this type of vessel (vessels.type, e.g. "Motor Yacht"). */
  vesselType: string | null;
  /** Only jobs on vessels doing this type of work (vessels.operation, e.g. "day_charter"). */
  operation: string | null;
  /** Only jobs in this country (from the job's port label, e.g. "Spain"). */
  area: string | null;
};

export const EMPTY_FILTERS: JobFilters = {
  query: '',
  contract: null,
  startWithinDays: null,
  minDayRate: null,
  qualifiedOnly: false,
  position: null,
  vesselType: null,
  operation: null,
  area: null,
};

export type FilterableJob = {
  title: string;
  role: string;
  day_rate: number | null;
  location?: string | null;
  vessel?: string | null;
  vessel_type?: string | null;
  vessel_operation?: string | null;
  employer?: string | null;
  contract_type?: string | null;
  start_date?: string | null;
  requires_cert_types?: string[] | null;
};

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function holdsAllCerts(required: string[] | null | undefined, held: string[]): boolean {
  const have = new Set(held.map((c) => c.trim().toUpperCase()));
  return (required ?? []).every((c) => have.has(c.trim().toUpperCase()));
}

export function filterJobs<T extends FilterableJob>(
  jobs: T[],
  f: JobFilters,
  ctx: { today: string; certs: string[]; areaOf?: (label: string | null | undefined) => string | null },
): T[] {
  const words = fold(f.query).split(/\s+/).filter(Boolean);
  return jobs.filter((j) => {
    if (words.length) {
      const haystack = fold([j.title, j.role, j.location, j.vessel, j.employer].filter(Boolean).join(' '));
      if (!words.every((w) => haystack.includes(w))) return false;
    }
    if (f.contract && j.contract_type !== f.contract) return false;
    if (f.startWithinDays != null) {
      if (!j.start_date) return false;
      if (daysBetween(ctx.today, j.start_date) > f.startWithinDays) return false;
    }
    if (f.minDayRate != null && (j.day_rate == null || j.day_rate < f.minDayRate)) return false;
    if (f.qualifiedOnly && !holdsAllCerts(j.requires_cert_types, ctx.certs)) return false;
    if (f.position && j.role.trim().toLowerCase() !== f.position.trim().toLowerCase()) return false;
    if (f.vesselType && (j.vessel_type ?? '').toLowerCase() !== f.vesselType.toLowerCase()) return false;
    if (f.operation && j.vessel_operation !== f.operation) return false;
    if (f.area && ((ctx.areaOf ?? countryOf)(j.location) ?? '').trim().toLowerCase() !== f.area.trim().toLowerCase()) return false;
    return true;
  });
}

/** How many filters (besides the search text) are switched on. */
export function activeFilterCount(f: JobFilters): number {
  return [
    f.contract != null,
    f.startWithinDays != null,
    f.minDayRate != null,
    f.qualifiedOnly,
    f.position != null,
    f.vesselType != null,
    f.operation != null,
  ].filter(Boolean).length;
}
