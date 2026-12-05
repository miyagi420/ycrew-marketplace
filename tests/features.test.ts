import assert from 'node:assert/strict';
import test from 'node:test';

import { asLocale, isDigestKind, NOTIFICATION_KINDS, notificationText } from '../supabase/functions/_shared/notification-text.ts';
import { addMonths, daysBetween, formatDate, monthGrid, toIso, todayIso } from '../src/lib/dates.ts';
import { activeFilterCount, EMPTY_FILTERS, filterJobs, holdsAllCerts } from '../src/lib/job-filter.ts';
import { PORTS, searchPorts } from '../src/lib/ports.ts';
import { certsNeedingAttention, certStatus } from '../src/lib/certs.ts';
import { nextHiringActions } from '../src/lib/status.ts';

// --- Calendar ---------------------------------------------------------------

test('month grid is Monday-first and padded to whole weeks', () => {
  // July 2030 starts on a Monday and has 31 days.
  const july = monthGrid(2030, 6);
  assert.equal(july[0], 1);
  assert.equal(july.length % 7, 0);
  assert.equal(july.filter((d) => d != null).length, 31);
  // February 2028 (leap year) starts on a Tuesday: one blank cell first.
  const feb = monthGrid(2028, 1);
  assert.equal(feb[0], null);
  assert.equal(feb[1], 1);
  assert.equal(feb.filter((d) => d != null).length, 29);
});

test('month arithmetic crosses years both ways', () => {
  assert.deepEqual(addMonths(2030, 11, 1), { year: 2031, month: 0 });
  assert.deepEqual(addMonths(2030, 0, -1), { year: 2029, month: 11 });
  assert.equal(toIso(2030, 0, 5), '2030-01-05');
  assert.equal(todayIso(new Date(2031, 2, 9)), '2031-03-09');
  assert.equal(daysBetween('2030-01-01', '2030-03-01'), 59);
});

test('formatDate ignores empty or malformed values', () => {
  assert.equal(formatDate('', 'en'), '');
  assert.equal(formatDate('2030-13-45', 'en'), '');
  assert.match(formatDate('2030-07-01', 'en'), /2030/);
});

// --- Ports ------------------------------------------------------------------

test('port search is case- and accent-insensitive and matches every word', () => {
  assert.ok(searchPorts('palma').some((p) => p.label.startsWith('Palma')));
  assert.ok(searchPorts('GOCEK').some((p) => p.label.startsWith('Göcek')));
  assert.deepEqual(searchPorts('fort lauderdale').map((p) => p.label), ['Fort Lauderdale, USA']);
  assert.equal(searchPorts('').length, PORTS.length);
  assert.equal(searchPorts('atlantis').length, 0);
});

test('every port has valid coordinates', () => {
  for (const p of PORTS) {
    assert.ok(Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180, p.label);
  }
});

// --- Job board filters --------------------------------------------------------

const jobs = [
  { id: 'a', title: 'Deckhand', role: 'Deckhand', day_rate: 250, location: 'Palma de Mallorca, Spain', contract_type: 'SEASONAL', start_date: '2030-07-01', requires_cert_types: ['STCW'] },
  { id: 'b', title: 'Chief Stew', role: 'Stewardess', day_rate: 400, location: 'Antibes, France', contract_type: 'PERMANENT', start_date: '2030-12-01', requires_cert_types: ['STCW', 'ENG1'], employer: 'Blue Fleet' },
  { id: 'c', title: 'Relief Chef', role: 'Chef', day_rate: null, location: null, contract_type: 'DAY', start_date: '2030-06-20', requires_cert_types: [] },
];
const ctx = { today: '2030-06-15', certs: ['stcw'] };

test('search matches title, role, port and employer, ignoring accents and case', () => {
  assert.deepEqual(filterJobs(jobs, { ...EMPTY_FILTERS, query: 'palma' }, ctx).map((j) => j.id), ['a']);
  assert.deepEqual(filterJobs(jobs, { ...EMPTY_FILTERS, query: 'blue fleet' }, ctx).map((j) => j.id), ['b']);
  assert.deepEqual(filterJobs(jobs, { ...EMPTY_FILTERS, query: 'STEW antibes' }, ctx).map((j) => j.id), ['b']);
  assert.equal(filterJobs(jobs, EMPTY_FILTERS, ctx).length, 3);
});

test('filters combine: contract, start window, minimum rate, certificates held', () => {
  assert.deepEqual(filterJobs(jobs, { ...EMPTY_FILTERS, contract: 'DAY' }, ctx).map((j) => j.id), ['c']);
  assert.deepEqual(filterJobs(jobs, { ...EMPTY_FILTERS, startWithinDays: 30 }, ctx).map((j) => j.id), ['a', 'c']);
  // A job with no day rate never passes a minimum-rate filter.
  assert.deepEqual(filterJobs(jobs, { ...EMPTY_FILTERS, minDayRate: 300 }, ctx).map((j) => j.id), ['b']);
  assert.deepEqual(filterJobs(jobs, { ...EMPTY_FILTERS, qualifiedOnly: true }, ctx).map((j) => j.id), ['a', 'c']);
  assert.equal(activeFilterCount({ ...EMPTY_FILTERS, query: 'x', minDayRate: 0, qualifiedOnly: true }), 2);
});

test('certificate check is case-insensitive and passes when nothing is required', () => {
  assert.ok(holdsAllCerts(['STCW'], ['stcw ']));
  assert.ok(holdsAllCerts([], []));
  assert.ok(!holdsAllCerts(['STCW', 'ENG1'], ['STCW']));
});

// --- Hiring pipeline ----------------------------------------------------------

test('employer pipeline offers one step forward plus reject, nothing after a decision', () => {
  assert.deepEqual(nextHiringActions('APPLIED').map((a) => a.status), ['SHORTLISTED', 'REJECTED']);
  assert.deepEqual(nextHiringActions('OFFER').map((a) => a.status), ['ACCEPTED', 'REJECTED']);
  for (const done of ['ACCEPTED', 'REJECTED', 'WITHDRAWN']) assert.deepEqual(nextHiringActions(done), []);
});

// --- Notification wording -----------------------------------------------------

test('every notification kind has text in all four languages', () => {
  for (const kind of NOTIFICATION_KINDS) {
    for (const locale of ['en', 'es', 'fr', 'it']) {
      const text = notificationText(kind, { job: 'Deckhand', name: 'Alex', status: 'SHORTLISTED' }, locale);
      assert.ok(text && text.title && text.body, `${kind}/${locale}`);
    }
  }
});

test('notification text translates statuses and fills in missing names', () => {
  assert.equal(notificationText('application_status', { job: 'Deckhand', status: 'REJECTED' }, 'en')?.body, 'Deckhand: Not selected');
  assert.equal(notificationText('application_status', { job: 'Deckhand', status: 'SHORTLISTED' }, 'es-ES')?.body, 'Deckhand: Preseleccionado');
  assert.match(notificationText('new_applicant', { job: 'Chef', name: '' }, 'en')!.body, /^A crew member applied for Chef/);
  assert.equal(notificationText('nope', {}, 'en'), null);
  assert.equal(asLocale('de'), 'en');
  assert.ok(!isDigestKind('message') && isDigestKind('new_applicant'));
});

// --- Certification expiry ---------------------------------------------------

test('cert status: none, valid, expiring within 90 days, expired', () => {
  const today = '2030-01-01';
  assert.equal(certStatus(null, today), 'none');
  assert.equal(certStatus('not-a-date', today), 'none');
  assert.equal(certStatus('2030-06-01', today), 'valid');
  assert.equal(certStatus('2030-04-01', today), 'expiring'); // 90 days away
  assert.equal(certStatus('2030-01-01', today), 'expiring'); // expires today
  assert.equal(certStatus('2029-12-31', today), 'expired');
});

test('counts only expired or expiring certificates', () => {
  const certs = [
    { expiry_date: '2029-01-01' },
    { expiry_date: '2030-02-01' },
    { expiry_date: '2031-01-01' },
    { expiry_date: null },
  ];
  assert.equal(certsNeedingAttention(certs, '2030-01-01'), 2);
  assert.equal(certsNeedingAttention([], '2030-01-01'), 0);
});
