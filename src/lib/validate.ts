/** Pure form-value checks, shared by the job and profile forms. */

/** A real calendar date written as YYYY-MM-DD (what Postgres `date` accepts). */
export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** Blank → null, a number ≥ 0 → that number, anything else → 'invalid'. */
export function parseAmount(value: string): number | null | 'invalid' {
  const text = value.trim();
  if (!text) return null;
  const n = Number(text);
  return Number.isFinite(n) && n >= 0 ? n : 'invalid';
}

/** Optional availability window. Returns an error code, or null when fine. */
export function checkDateRange(from: string, to: string): 'badDate' | 'endBeforeStart' | null {
  const a = from.trim();
  const b = to.trim();
  if ((a && !isIsoDate(a)) || (b && !isIsoDate(b))) return 'badDate';
  if (a && b && b < a) return 'endBeforeStart';
  return null;
}
