/**
 * Countries ("areas") for the map filters. Pure, so it is unit-tested.
 * Places are stored as port labels like "Palma de Mallorca, Spain"; the area
 * is the part after the last comma, or the whole label for city-states
 * such as "Monaco" or "Gibraltar".
 */

export function countryFromLabel(
  label: string | null | undefined,
  knownPorts: readonly { label: string }[] = [],
): string | null {
  const clean = (label ?? '').trim();
  if (!clean) return null;
  if (!clean.includes(',')) {
    // A place typed without its country ("Antibes"): use the known port of that name.
    const lower = clean.toLowerCase();
    const port = knownPorts.find((p) => p.label.toLowerCase().split(',')[0].trim() === lower);
    if (port) return countryFromLabel(port.label);
  }
  const parts = clean.split(',');
  const last = parts[parts.length - 1].trim();
  return last || null;
}

/** The area of a stored place: its country column if set, else from the label. */
export function areaOf(
  row: { country?: string | null; label?: string | null },
  knownPorts: readonly { label: string }[] = [],
): string | null {
  return row.country?.trim() || countryFromLabel(row.label, knownPorts);
}

/** Areas present in a list, most common first (ties alphabetical). */
export function areaCounts(items: { area?: string | null }[]): { area: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const i of items) if (i.area) counts.set(i.area, (counts.get(i.area) ?? 0) + 1);
  return [...counts.entries()]
    .map(([area, count]) => ({ area, count }))
    .sort((a, b) => b.count - a.count || a.area.localeCompare(b.area));
}

export const sameArea = (a: string | null | undefined, b: string | null | undefined) =>
  !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
