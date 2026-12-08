import assert from 'node:assert/strict';
import test from 'node:test';

import { EMPTY_FILTERS, activeFilterCount, filterJobs } from '../src/lib/job-filter.ts';
import {
  checkSlots,
  crewSummary,
  feetFromMetres,
  formatLength,
  metresFromFeet,
  openCount,
  parseVessel,
  positionFromTitle,
  positionKeyForTitle,
  positionTitle,
  samePosition,
  vesselTypeKey,
  type CrewSlot,
} from '../src/lib/positions.ts';

// --- Positions ----------------------------------------------------------------

test('positions: predefined codes map to stable English titles, Other uses the custom title', () => {
  assert.equal(positionTitle('chief_stewardess'), 'Chief Stewardess');
  assert.equal(positionTitle('other', '  Sous   Chef '), 'Sous Chef');
  assert.deepEqual(positionFromTitle('deckhand'), { code: 'deckhand', custom: '' });
  assert.deepEqual(positionFromTitle('Diving Instructor'), { code: 'other', custom: 'Diving Instructor' });
  assert.equal(positionKeyForTitle('Marine Engineer'), 'positions.marine_engineer');
  assert.equal(positionKeyForTitle('Nanny'), null);
});

test('positions: custom titles are the same position regardless of case', () => {
  const a = { position: 'other', custom_title: 'Bosun' };
  assert.ok(samePosition(a, { position: 'other', custom_title: ' bosun ' }));
  assert.ok(!samePosition(a, { position: 'other', custom_title: 'Purser' }));
  assert.ok(samePosition({ position: 'chef', custom_title: null }, { position: 'chef', custom_title: null }));
});

test('vessel types: known types are translatable, others shown as typed', () => {
  assert.equal(vesselTypeKey('Sailing Yacht'), 'vesselTypes.sailing');
  assert.equal(vesselTypeKey('Trawler'), null);
});

// --- Vessel form ----------------------------------------------------------------

const draft = { name: 'MY Serenity', type: 'Motor Yacht', length: '60', unit: 'm' as const, buildYear: '', maxCrew: '12' };

test('vessel form: valid input is normalised; feet are stored as metres', () => {
  assert.deepEqual(parseVessel(draft, 2026), {
    ok: { name: 'MY Serenity', type: 'Motor Yacht', length_m: 60, build_year: null, max_crew: 12 },
  });
  const ft = parseVessel({ ...draft, length: '100', unit: 'ft' }, 2026);
  assert.ok('ok' in ft && ft.ok.length_m === 30.48);
  assert.equal(feetFromMetres(30.48), 100);
  // 147.6 ft is stored as 44.99 m; the display rounds metres without losing the feet value.
  assert.equal(formatLength(44.99), '45 m · 147.6 ft');
  assert.equal(metresFromFeet(196.9), 60.02);
});

test('vessel form: rejects missing name/type and impossible numbers', () => {
  assert.deepEqual(parseVessel({ ...draft, name: ' ' }, 2026), { error: 'name' });
  assert.deepEqual(parseVessel({ ...draft, type: '' }, 2026), { error: 'type' });
  assert.deepEqual(parseVessel({ ...draft, length: '-3' }, 2026), { error: 'length' });
  assert.deepEqual(parseVessel({ ...draft, length: 'abc' }, 2026), { error: 'length' });
  assert.deepEqual(parseVessel({ ...draft, buildYear: '1700' }, 2026), { error: 'buildYear' });
  assert.deepEqual(parseVessel({ ...draft, buildYear: '2040' }, 2026), { error: 'buildYear' });
  assert.deepEqual(parseVessel({ ...draft, maxCrew: '0' }, 2026), { error: 'maxCrew' });
  assert.deepEqual(parseVessel({ ...draft, maxCrew: '2.5' }, 2026), { error: 'maxCrew' });
});

// --- Crew requirements ------------------------------------------------------------

const slots: CrewSlot[] = [
  { position: 'captain', custom_title: null, required: 1, onboard: 1 },
  { position: 'chef', custom_title: null, required: 1, onboard: 0 },
  { position: 'deckhand', custom_title: null, required: 2, onboard: 1 },
  { position: 'stewardess', custom_title: null, required: 2, onboard: 0 },
  { position: 'chief_engineer', custom_title: null, required: 1, onboard: 1 },
];

test('crew requirements: open positions are required minus on board, never negative', () => {
  assert.equal(openCount({ required: 2, onboard: 1 }), 1);
  assert.equal(openCount({ required: 1, onboard: 3 }), 0);
  assert.deepEqual(crewSummary(slots, 10), { required: 7, onboard: 3, open: 4, berthsFree: 7, overCapacity: false });
  assert.deepEqual(crewSummary(slots, null).berthsFree, null);
  assert.equal(crewSummary(slots, 6).overCapacity, true);
});

test('crew requirements: checks custom titles, duplicates and capacity', () => {
  assert.equal(checkSlots(slots, 10), null);
  assert.equal(checkSlots([...slots, { position: 'other', custom_title: ' ', required: 1, onboard: 0 }], 20), 'customTitle');
  assert.equal(checkSlots([...slots, { position: 'chef', custom_title: null, required: 1, onboard: 0 }], 20), 'duplicate');
  assert.equal(checkSlots(slots, 6), 'overCapacity');
});

// --- Crew-side filters ------------------------------------------------------------

test('job filters: by position and by vessel type', () => {
  const jobs = [
    { title: 'Deck', role: 'Deckhand', day_rate: null, vessel_type: 'Motor Yacht' },
    { title: 'Galley', role: 'Chef', day_rate: null, vessel_type: 'Sailing Yacht' },
    { title: 'Kids', role: 'Nanny', day_rate: null, vessel_type: null },
  ];
  const ctx = { today: '2026-12-07', certs: [] };
  assert.deepEqual(
    filterJobs(jobs, { ...EMPTY_FILTERS, position: 'deckhand' }, ctx).map((j) => j.title),
    ['Deck'],
  );
  assert.deepEqual(
    filterJobs(jobs, { ...EMPTY_FILTERS, vesselType: 'Sailing Yacht' }, ctx).map((j) => j.title),
    ['Galley'],
  );
  assert.equal(activeFilterCount({ ...EMPTY_FILTERS, position: 'Chef', vesselType: 'Superyacht' }), 2);
});
