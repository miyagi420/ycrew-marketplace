/**
 * Yacht certificate catalogue. Pure, so it is unit-tested.
 *
 * Jobs store required certificates in jobs.requires_cert_types and crew store
 * theirs in certifications.type. Both use the codes below, so "does this crew
 * member hold what the job asks for?" is an exact comparison. Anything not in
 * the catalogue is kept as typed (upper-cased), so nobody is blocked.
 */
import type { PositionCode } from './positions';

export const CERT_CODES = [
  'STCW',
  'ENG1',
  'PDSD',
  'MED_FIRST_AID',
  'VHF_SRC',
  'GMDSS_GOC',
  'POWERBOAT_L2',
  'DAY_SKIPPER',
  'YM_COASTAL',
  'YM_OFFSHORE',
  'YM_OCEAN',
  'OOW_3000',
  'MASTER_500',
  'MASTER_3000',
  'AEC',
  'Y4',
  'Y3',
  'ETO',
  'FOOD_HYGIENE_L2',
  'SHIP_COOK',
  'GUEST_INTERIOR',
] as const;

export type CertCode = (typeof CERT_CODES)[number];

const CODE_SET = new Set<string>(CERT_CODES);

/** What employers usually ask for, by position. Suggestions only: the employer decides. */
export const SUGGESTED_CERTS: Record<Exclude<PositionCode, 'other'>, CertCode[]> = {
  captain: ['STCW', 'ENG1', 'MASTER_500', 'GMDSS_GOC', 'PDSD'],
  skipper: ['STCW', 'ENG1', 'YM_OFFSHORE', 'VHF_SRC', 'POWERBOAT_L2'],
  chief_officer: ['STCW', 'ENG1', 'OOW_3000', 'GMDSS_GOC', 'PDSD'],
  deckhand: ['STCW', 'ENG1', 'POWERBOAT_L2', 'PDSD', 'VHF_SRC'],
  chief_stewardess: ['STCW', 'ENG1', 'FOOD_HYGIENE_L2', 'GUEST_INTERIOR', 'PDSD'],
  stewardess: ['STCW', 'ENG1', 'FOOD_HYGIENE_L2', 'GUEST_INTERIOR'],
  chef: ['STCW', 'ENG1', 'SHIP_COOK', 'FOOD_HYGIENE_L2'],
  chief_engineer: ['STCW', 'ENG1', 'Y3', 'AEC'],
  marine_engineer: ['STCW', 'ENG1', 'AEC', 'Y4'],
  electrician: ['STCW', 'ENG1', 'ETO'],
};

export function suggestedCerts(position: PositionCode | null | undefined): CertCode[] {
  if (!position || position === 'other') return ['STCW', 'ENG1'];
  return SUGGESTED_CERTS[position];
}

/** Common ways people type these, mapped to the catalogue code. */
const ALIASES: Record<string, CertCode> = {
  'STCW BASIC': 'STCW',
  'STCW BST': 'STCW',
  'STCW 95': 'STCW',
  'BASIC SAFETY TRAINING': 'STCW',
  'ENG 1': 'ENG1',
  'ENG1 MEDICAL': 'ENG1',
  'PB2': 'POWERBOAT_L2',
  'POWERBOAT 2': 'POWERBOAT_L2',
  'POWERBOAT LEVEL 2': 'POWERBOAT_L2',
  'RYA POWERBOAT LEVEL 2': 'POWERBOAT_L2',
  'VHF': 'VHF_SRC',
  'SRC': 'VHF_SRC',
  'GOC': 'GMDSS_GOC',
  'DAY SKIPPER': 'DAY_SKIPPER',
  'YACHTMASTER COASTAL': 'YM_COASTAL',
  'YACHTMASTER OFFSHORE': 'YM_OFFSHORE',
  'YACHTMASTER OCEAN': 'YM_OCEAN',
  'YACHTMASTER': 'YM_OFFSHORE',
  'OOW': 'OOW_3000',
  'MASTER 500': 'MASTER_500',
  'MASTER 500GT': 'MASTER_500',
  'MASTER 3000': 'MASTER_3000',
  'MASTER 3000GT': 'MASTER_3000',
  'FOOD HYGIENE': 'FOOD_HYGIENE_L2',
  'FOOD HYGIENE LEVEL 2': 'FOOD_HYGIENE_L2',
  'SHIPS COOK': 'SHIP_COOK',
  "SHIP'S COOK": 'SHIP_COOK',
  'MEDICAL FIRST AID': 'MED_FIRST_AID',
  'GUEST': 'GUEST_INTERIOR',
};

/** The stored form of a certificate: a catalogue code, or the trimmed, upper-cased text. */
export function normalizeCert(input: string): string {
  const clean = input.trim().replace(/\s+/g, ' ').toUpperCase();
  if (!clean) return '';
  const underscored = clean.replace(/[\s-]+/g, '_');
  if (CODE_SET.has(clean)) return clean;
  if (CODE_SET.has(underscored)) return underscored;
  return ALIASES[clean] ?? clean;
}

export const isCatalogueCert = (code: string) => CODE_SET.has(code);

/** i18n key for a catalogue certificate, or null to show the stored text as is. */
export function certKey(code: string): string | null {
  return CODE_SET.has(code) ? `certificates.${code}` : null;
}

/** Add or remove one certificate, keeping order and no duplicates. */
export function toggleCert(list: string[], code: string): string[] {
  const c = normalizeCert(code);
  if (!c) return list;
  return list.includes(c) ? list.filter((x) => x !== c) : [...list, c];
}
