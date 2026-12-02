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
