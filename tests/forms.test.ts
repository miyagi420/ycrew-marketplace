import assert from 'node:assert/strict';
import test from 'node:test';

import { parseLatLng } from '../src/lib/geo.ts';
import { applicationBucket, jobBucket } from '../src/lib/status.ts';
import { checkDateRange, isIsoDate, parseAmount } from '../src/lib/validate.ts';

// --- Map coordinates -------------------------------------------------------

test('empty coordinates are "no location", not 0,0', () => {
  assert.equal(parseLatLng('', ''), null);
  assert.equal(parseLatLng('  ', '7.1'), null);
  assert.equal(parseLatLng('43.6', ''), null);
});

test('valid coordinates parse, out-of-range ones are rejected', () => {
  assert.deepEqual(parseLatLng('43.6', '7.1'), { lat: 43.6, lng: 7.1 });
  assert.deepEqual(parseLatLng(' -17.65 ', '-149.4'), { lat: -17.65, lng: -149.4 });
  assert.equal(parseLatLng('91', '7'), null);
  assert.equal(parseLatLng('43', '181'), null);
  assert.equal(parseLatLng('abc', '7'), null);
});

// --- Form values -------------------------------------------------------------

test('dates must be real YYYY-MM-DD dates', () => {
  assert.equal(isIsoDate('2026-06-15'), true);
  assert.equal(isIsoDate('June 1st'), false);
  assert.equal(isIsoDate('2026-02-30'), false);
  assert.equal(isIsoDate('2026-6-1'), false);
});

test('amounts are blank, a non-negative number, or invalid', () => {
  assert.equal(parseAmount(''), null);
  assert.equal(parseAmount(' 190 '), 190);
  assert.equal(parseAmount('0'), 0);
  assert.equal(parseAmount('-50'), 'invalid');
  assert.equal(parseAmount('ten'), 'invalid');
});

test('availability ranges: optional, valid dates, start before end', () => {
  assert.equal(checkDateRange('', ''), null);
  assert.equal(checkDateRange('2026-06-01', '2026-10-31'), null);
  assert.equal(checkDateRange('2026-06-01', ''), null);
  assert.equal(checkDateRange('June', ''), 'badDate');
  assert.equal(checkDateRange('2026-10-31', '2026-06-01'), 'endBeforeStart');
});

// --- Status tabs -------------------------------------------------------------

test('applications are split into active / rejected / archived tabs', () => {
  for (const s of ['APPLIED', 'SHORTLISTED', 'INTERVIEW', 'OFFER']) {
    assert.equal(applicationBucket(s), 'active', s);
  }
  assert.equal(applicationBucket('REJECTED'), 'rejected');
  assert.equal(applicationBucket('ACCEPTED'), 'archived');
  assert.equal(applicationBucket('WITHDRAWN'), 'archived');
});

test('jobs are split into active (open/draft) and archived', () => {
  assert.equal(jobBucket('OPEN'), 'active');
  assert.equal(jobBucket('DRAFT'), 'active');
  for (const s of ['CLOSED', 'FILLED', 'ARCHIVED']) assert.equal(jobBucket(s), 'archived', s);
});
