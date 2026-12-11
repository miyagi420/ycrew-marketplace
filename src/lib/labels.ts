/**
 * Translated labels for values that come from the database or the shared
 * scorer (supabase/functions/_shared/score.ts), which speak English / enum
 * codes. Unknown values fall back to the raw text rather than disappearing.
 */
import type { TFunction } from 'i18next';

import { certKey } from './certificates';
import { isVesselOperation, positionKeyForTitle, vesselTypeKey } from './positions';

const REASON_KEYS: Record<string, string> = {
  'Role matches your experience': 'roleMatch',
  'All required certifications held': 'certsHeld',
  'Experience meets requirements': 'experienceOk',
  'Experience on similar vessel type': 'vesselType',
  'Available for the start date': 'available',
  'Located in the cruising area': 'location',
  Multilingual: 'multilingual',
};

export function reasonLabel(t: TFunction, reason: string): string {
  const key = REASON_KEYS[reason];
  return key ? t(`match.reason.${key}`) : reason;
}

export function tierLabel(t: TFunction, score: number): string {
  if (score >= 90) return t('match.tier.excellent');
  if (score >= 75) return t('match.tier.strong');
  if (score >= 60) return t('match.tier.good');
  if (score >= 40) return t('match.tier.partial');
  return t('match.tier.weak');
}

/** APPLIED → "Applied", OPEN → "Open", … in the current language. */
export function statusLabel(t: TFunction, status: string): string {
  return t(`status.${status}`, { defaultValue: status });
}

/** A job's position title in the current language (custom titles as typed). */
export function positionLabel(t: TFunction, title: string | null | undefined): string {
  const key = positionKeyForTitle(title);
  return key ? t(key) : (title ?? '');
}

/** A vessel type in the current language (custom types as typed). */
export function vesselTypeLabel(t: TFunction, type: string | null | undefined): string {
  const key = vesselTypeKey(type);
  return key ? t(key) : (type ?? '');
}

/** A certificate in the current language (anything outside the catalogue as stored). */
export function certLabel(t: TFunction, code: string): string {
  const key = certKey(code);
  return key ? t(key) : code;
}

/** A vessel's type of work ("Day charter", …), or '' when not stated. */
export function operationLabel(t: TFunction, operation: string | null | undefined): string {
  return isVesselOperation(operation) ? t(`operations.${operation}`) : '';
}

/** "2 years", "18 months", or '' for none. */
export function experienceLabel(t: TFunction, months: number | null | undefined): string {
  if (!months || months <= 0) return '';
  return months % 12 === 0 ? t('common.years', { count: months / 12 }) : t('job.months', { count: months });
}
