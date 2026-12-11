import assert from 'node:assert/strict';
import test from 'node:test';

import { areaCounts, areaOf, countryFromLabel, sameArea } from '../src/lib/areas.ts';
import { CERT_CODES, normalizeCert, SUGGESTED_CERTS, suggestedCerts, toggleCert } from '../src/lib/certificates.ts';
import { EMPTY_FILTERS, activeFilterCount, filterJobs, holdsAllCerts } from '../src/lib/job-filter.ts';
import { monthsFromYears, POSITION_CODES, yearsText } from '../src/lib/positions.ts';

test('certificates: typed names map to one stored code, unknown text is kept', () => {
  assert.equal(normalizeCert(' stcw '), 'STCW');
  assert.equal(normalizeCert('Eng 1'), 'ENG1');
  assert.equal(normalizeCert('powerboat level 2'), 'POWERBOAT_L2');
  assert.equal(normalizeCert('yachtmaster offshore'), 'YM_OFFSHORE');
  assert.equal(normalizeCert('food hygiene'), 'FOOD_HYGIENE_L2');
  assert.equal(normalizeCert('master 500'), 'MASTER_500');
  assert.equal(normalizeCert('Wine sommelier'), 'WINE SOMMELIER');
  assert.equal(normalizeCert('   '), '');
  // A job asking for a catalogue cert matches a crew member who typed it differently.
  assert.ok(holdsAllCerts(['ENG1', 'POWERBOAT_L2'], ['eng1', normalizeCert('PB2')]));
});

test('certificates: every position has suggestions from the catalogue', () => {
  for (const p of POSITION_CODES) {
    const s = SUGGESTED_CERTS[p];
    assert.ok(s.length >= 2, p);
    assert.ok(s.every((c) => (CERT_CODES as readonly string[]).includes(c)), p);
  }
  assert.deepEqual(suggestedCerts('other'), ['STCW', 'ENG1']);
  assert.deepEqual(suggestedCerts(null), ['STCW', 'ENG1']);
  assert.ok(suggestedCerts('skipper').includes('YM_OFFSHORE'));
  assert.ok(suggestedCerts('stewardess').includes('FOOD_HYGIENE_L2'));
});

test('certificates: toggling adds once and removes', () => {
  assert.deepEqual(toggleCert([], 'stcw'), ['STCW']);
  assert.deepEqual(toggleCert(['STCW'], 'STCW'), []);
  assert.deepEqual(toggleCert(['STCW'], 'eng 1'), ['STCW', 'ENG1']);
  assert.deepEqual(toggleCert(['STCW'], ' '), ['STCW']);
});

test('experience: years in, months stored, years shown', () => {
  assert.equal(monthsFromYears(2), 24);
  assert.equal(monthsFromYears(1.5), 18);
  assert.equal(yearsText(24), '2');
  assert.equal(yearsText(18), '1.5');
  assert.equal(yearsText(0), '');
  assert.equal(yearsText(null), '');
});

test('areas: country from a port label, counted most common first', () => {
  assert.equal(countryFromLabel('Palma de Mallorca, Spain'), 'Spain');
  assert.equal(countryFromLabel('Athens (Piraeus), Greece'), 'Greece');
  assert.equal(countryFromLabel('Monaco'), 'Monaco');
  assert.equal(countryFromLabel('  '), null);
  const ports = [{ label: 'Antibes, France' }, { label: 'Monaco' }];
  assert.equal(countryFromLabel('Antibes', ports), 'France');
  assert.equal(countryFromLabel('antibes', ports), 'France');
  assert.equal(countryFromLabel('Monaco', ports), 'Monaco');
  assert.equal(countryFromLabel('Somewhere', ports), 'Somewhere');
  assert.equal(areaOf({ country: 'France', label: 'Antibes' }), 'France');
  assert.equal(areaOf({ country: null, label: 'Ibiza, Spain' }), 'Spain');
  assert.deepEqual(
    areaCounts([{ area: 'Spain' }, { area: 'France' }, { area: 'Spain' }, { area: null }, { area: 'Croatia' }]),
    [
      { area: 'Spain', count: 2 },
      { area: 'Croatia', count: 1 },
      { area: 'France', count: 1 },
    ],
  );
  assert.ok(sameArea('spain', 'Spain '));
  assert.ok(!sameArea(null, 'Spain'));
});

test('job filters: by type of work and by country', () => {
  const jobs = [
    { title: 'A', role: 'Deckhand', day_rate: null, location: 'Ibiza, Spain', vessel_operation: 'day_charter' },
    { title: 'B', role: 'Chef', day_rate: null, location: 'Antibes, France', vessel_operation: 'private' },
    { title: 'C', role: 'Skipper', day_rate: null, location: null, vessel_operation: null },
  ];
  const ctx = { today: '2027-01-01', certs: [] };
  assert.deepEqual(
    filterJobs(jobs, { ...EMPTY_FILTERS, operation: 'day_charter' }, ctx).map((j) => j.title),
    ['A'],
  );
  assert.deepEqual(filterJobs(jobs, { ...EMPTY_FILTERS, area: 'france' }, ctx).map((j) => j.title), ['B']);
  assert.equal(activeFilterCount({ ...EMPTY_FILTERS, operation: 'private' }), 1);
  // The country is chosen on the page, not in the filter sheet, so it is not counted there.
  assert.equal(activeFilterCount({ ...EMPTY_FILTERS, area: 'Spain' }), 0);
});
