/** Which tab an application or job belongs in. Pure, so it's unit-tested. */

export type ApplicationBucket = 'active' | 'rejected' | 'archived';

export function applicationBucket(status: string): ApplicationBucket {
  if (status === 'REJECTED') return 'rejected';
  if (status === 'ACCEPTED' || status === 'WITHDRAWN') return 'archived';
  return 'active';
}

export type JobBucket = 'active' | 'archived';

export function jobBucket(status: string): JobBucket {
  return status === 'OPEN' || status === 'DRAFT' ? 'active' : 'archived';
}

export type HiringAction = { labelKey: string; status: string };

/**
 * The next pipeline steps an employer can take. Mirrors the server-side state
 * machine in transition_application() — the server is what enforces it.
 */
export function nextHiringActions(status: string): HiringAction[] {
  const forward: Record<string, HiringAction> = {
    APPLIED: { labelKey: 'owner.shortlist', status: 'SHORTLISTED' },
    SHORTLISTED: { labelKey: 'owner.interview', status: 'INTERVIEW' },
    INTERVIEW: { labelKey: 'owner.offer', status: 'OFFER' },
    OFFER: { labelKey: 'owner.accept', status: 'ACCEPTED' },
  };
  const next = forward[status];
  return next ? [next, { labelKey: 'owner.reject', status: 'REJECTED' }] : [];
}
