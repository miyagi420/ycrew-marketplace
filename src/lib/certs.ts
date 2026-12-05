/**
 * Certification expiry status. Pure (no imports) so the unit tests can load it.
 * Dates are YYYY-MM-DD strings; `today` is passed in so results are testable.
 */

export type CertStatus = 'valid' | 'expiring' | 'expired' | 'none';

/** A certificate expiring within this many days needs attention. */
export const EXPIRING_WINDOW_DAYS = 90;

const DAY_MS = 86_400_000;

export function certStatus(expiry: string | null | undefined, today: string): CertStatus {
  if (!expiry) return 'none';
  const end = Date.parse(`${expiry}T00:00:00Z`);
  const now = Date.parse(`${today}T00:00:00Z`);
  if (Number.isNaN(end) || Number.isNaN(now)) return 'none';
  const days = Math.round((end - now) / DAY_MS);
  if (days < 0) return 'expired';
  if (days <= EXPIRING_WINDOW_DAYS) return 'expiring';
  return 'valid';
}

/** How many certificates are expired or expire within the window. */
export function certsNeedingAttention(certs: { expiry_date: string | null }[], today: string): number {
  return certs.filter((c) => {
    const s = certStatus(c.expiry_date, today);
    return s === 'expired' || s === 'expiring';
  }).length;
}
