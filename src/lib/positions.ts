/**
 * Crew positions, vessel types and crew-requirement maths. Pure, so it is
 * unit-tested (tests/vessels.test.ts).
 *
 * Positions are stored as a code in vessel_crew_slots.position ('other' plus a
 * custom title for anything not in the list). Jobs keep the human title in
 * jobs.role (e.g. "Deckhand", "Sous Chef"), which the matching score compares
 * with the crew member's own roles, so it stays English and stable.
 */

export const POSITION_CODES = [
  'captain',
  'skipper',
  'chief_officer',
  'deckhand',
  'stewardess',
  'chief_stewardess',
  'chef',
  'chief_engineer',
  'marine_engineer',
  'electrician',
] as const;

export type PositionCode = (typeof POSITION_CODES)[number] | 'other';

export const POSITION_TITLES: Record<Exclude<PositionCode, 'other'>, string> = {
  captain: 'Captain',
  skipper: 'Skipper',
  chief_officer: 'Chief Officer',
  deckhand: 'Deckhand',
  stewardess: 'Stewardess',
  chief_stewardess: 'Chief Stewardess',
  chef: 'Chef',
  chief_engineer: 'Chief Engineer',
  marine_engineer: 'Marine Engineer',
  electrician: 'Electrician',
};

export const MAX_CUSTOM_TITLE = 60;

/** The stored job title for a position: the English name, or the custom title. */
export function positionTitle(code: PositionCode, customTitle?: string | null): string {
  if (code === 'other') return (customTitle ?? '').trim().replace(/\s+/g, ' ');
  return POSITION_TITLES[code];
}

/** Reverse of positionTitle, for editing an existing job's role. */
export function positionFromTitle(title: string | null | undefined): { code: PositionCode; custom: string } {
  const clean = (title ?? '').trim();
  if (!clean) return { code: 'deckhand', custom: '' };
  const lower = clean.toLowerCase();
  const code = POSITION_CODES.find((c) => POSITION_TITLES[c].toLowerCase() === lower);
  return code ? { code, custom: '' } : { code: 'other', custom: clean };
}

/** i18n key of a predefined position title, or null for custom titles. */
export function positionKeyForTitle(title: string | null | undefined): string | null {
  const { code } = positionFromTitle(title);
  return code === 'other' ? null : `positions.${code}`;
}

/** Same position on a vessel? (Custom titles compare case-insensitively.) */
export function samePosition(
  a: { position: string; custom_title: string | null },
  b: { position: string; custom_title: string | null },
): boolean {
  if (a.position !== b.position) return false;
  if (a.position !== 'other') return true;
  return (a.custom_title ?? '').trim().toLowerCase() === (b.custom_title ?? '').trim().toLowerCase();
}

// ---------------------------------------------------------------------------
// Vessel types (stored in English in vessels.type; crew boat types match on it)
// ---------------------------------------------------------------------------
export const VESSEL_TYPES = [
  'Motor Yacht',
  'Sailing Yacht',
  'Superyacht',
  'Catamaran',
  'Explorer Yacht',
  'Gulet',
] as const;

const VESSEL_TYPE_KEYS: Record<string, string> = {
  'Motor Yacht': 'motor',
  'Sailing Yacht': 'sailing',
  Superyacht: 'superyacht',
  Catamaran: 'catamaran',
  'Explorer Yacht': 'explorer',
  Gulet: 'gulet',
};

/** i18n key of a predefined vessel type, or null for anything else. */
export function vesselTypeKey(type: string | null | undefined): string | null {
  const key = type ? VESSEL_TYPE_KEYS[type] : undefined;
  return key ? `vesselTypes.${key}` : null;
}

export function isPresetVesselType(type: string | null | undefined): boolean {
  return !!type && type in VESSEL_TYPE_KEYS;
}

// ---------------------------------------------------------------------------
// Type of work on a vessel (vessels.operation)
// ---------------------------------------------------------------------------
export const VESSEL_OPERATIONS = ['day_charter', 'term_charter', 'private', 'private_charter'] as const;
export type VesselOperation = (typeof VESSEL_OPERATIONS)[number];

export const isVesselOperation = (v: unknown): v is VesselOperation =>
  typeof v === 'string' && (VESSEL_OPERATIONS as readonly string[]).includes(v);

// ---------------------------------------------------------------------------
// Experience: entered in years, stored in months (jobs.min_exp_months,
// crew_profiles.experience_months).
// ---------------------------------------------------------------------------
export const monthsFromYears = (years: number) => Math.round(years * 12);
/** Years for an input field: whole years, or one decimal ("1.5"). */
export const yearsText = (months: number | null | undefined) =>
  months == null || months <= 0 ? '' : String(Math.round((months / 12) * 10) / 10);

// ---------------------------------------------------------------------------
// Length units
// ---------------------------------------------------------------------------
export const FT_PER_M = 3.28084;
export const metresFromFeet = (ft: number) => Math.round((ft / FT_PER_M) * 100) / 100;
export const feetFromMetres = (m: number) => Math.round(m * FT_PER_M * 10) / 10;
/** Display form, e.g. "45 m · 147.6 ft". Metres are stored to 2 decimals so feet round-trip; shown to 1. */
export const formatLength = (m: number) => `${Math.round(m * 10) / 10} m · ${feetFromMetres(m)} ft`;

// ---------------------------------------------------------------------------
// Vessel form validation (the database enforces the same limits)
// ---------------------------------------------------------------------------
export type VesselDraft = {
  name: string;
  type: string;
  length: string;
  unit: 'm' | 'ft';
  buildYear: string;
  maxCrew: string;
};

export type VesselInput = {
  name: string;
  type: string;
  length_m: number | null;
  build_year: number | null;
  max_crew: number | null;
};

export type VesselError = 'name' | 'type' | 'length' | 'buildYear' | 'maxCrew';

const num = (s: string) => {
  const v = s.trim().replace(',', '.');
  if (!v) return null;
  return /^\d+(\.\d+)?$/.test(v) ? Number(v) : NaN;
};

export function parseVessel(d: VesselDraft, currentYear: number): { ok: VesselInput } | { error: VesselError } {
  const name = d.name.trim();
  if (!name || name.length > 120) return { error: 'name' };
  const type = d.type.trim();
  if (!type || type.length > 60) return { error: 'type' };

  const len = num(d.length);
  if (Number.isNaN(len) || (len != null && (len <= 0 || len >= (d.unit === 'ft' ? 3280 : 1000)))) {
    return { error: 'length' };
  }
  const year = num(d.buildYear);
  if (Number.isNaN(year) || (year != null && (!Number.isInteger(year) || year < 1850 || year > currentYear + 3))) {
    return { error: 'buildYear' };
  }
  const crew = num(d.maxCrew);
  if (Number.isNaN(crew) || (crew != null && (!Number.isInteger(crew) || crew < 1 || crew > 500))) {
    return { error: 'maxCrew' };
  }
  return {
    ok: {
      name,
      type,
      length_m: len == null ? null : d.unit === 'ft' ? metresFromFeet(len) : len,
      build_year: year,
      max_crew: crew,
    },
  };
}

// ---------------------------------------------------------------------------
// Crew requirements
// ---------------------------------------------------------------------------
export type CrewSlot = {
  id?: string;
  position: PositionCode;
  custom_title: string | null;
  required: number;
  onboard: number;
};

/** Positions still to fill for one requirement line. */
export const openCount = (s: Pick<CrewSlot, 'required' | 'onboard'>) => Math.max(s.required - s.onboard, 0);

export type CrewSummary = {
  required: number;
  onboard: number;
  open: number;
  /** Berths left on board (max crew - crew on board), or null without a capacity. */
  berthsFree: number | null;
  /** Planned crew is larger than the vessel can take. */
  overCapacity: boolean;
};

export function crewSummary(slots: Pick<CrewSlot, 'required' | 'onboard'>[], maxCrew: number | null): CrewSummary {
  const required = slots.reduce((n, s) => n + s.required, 0);
  const onboard = slots.reduce((n, s) => n + s.onboard, 0);
  const open = slots.reduce((n, s) => n + openCount(s), 0);
  return {
    required,
    onboard,
    open,
    berthsFree: maxCrew == null ? null : Math.max(maxCrew - onboard, 0),
    overCapacity: maxCrew != null && required > maxCrew,
  };
}

export type SlotError = 'customTitle' | 'duplicate' | 'overCapacity';

/** Checks a whole requirements list before saving. */
export function checkSlots(slots: CrewSlot[], maxCrew: number | null): SlotError | null {
  for (const s of slots) {
    if (s.position === 'other') {
      const title = (s.custom_title ?? '').trim();
      if (!title || title.length > MAX_CUSTOM_TITLE) return 'customTitle';
    }
  }
  for (let i = 0; i < slots.length; i++) {
    for (let j = i + 1; j < slots.length; j++) {
      if (samePosition(slots[i], slots[j])) return 'duplicate';
    }
  }
  if (crewSummary(slots, maxCrew).overCapacity) return 'overCapacity';
  return null;
}
