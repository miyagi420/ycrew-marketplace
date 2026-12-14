import assert from 'node:assert/strict';
import test from 'node:test';

import { readAllPages, readInBatches } from '../supabase/functions/_shared/read-all.ts';

const table = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `id-${String(i).padStart(4, '0')}` }));
const page = (rows: { id: string }[], afterId: string, limit: number) => ({
  data: rows.filter((r) => r.id > afterId).slice(0, limit),
  error: null,
});

test('readAllPages: returns every row once, in order, past the page limit', async () => {
  const rows = table(25);
  let calls = 0;
  const all = await readAllPages(async (afterId, limit) => {
    calls += 1;
    return page(rows, afterId, limit);
  }, 10);
  assert.deepEqual(all, { data: rows, error: null });
  assert.equal(calls, 3);
});

test('readAllPages: stops when the last page is exactly full, and on an empty table', async () => {
  const rows = table(20);
  assert.deepEqual((await readAllPages(async (a, l) => page(rows, a, l), 10)).data, rows);
  assert.deepEqual(await readAllPages(async () => ({ data: [], error: null })), { data: [], error: null });
});

test('readAllPages: a row removed between pages does not hide another one', async () => {
  let rows = table(20);
  const { data } = await readAllPages(async (afterId, limit) => {
    const result = page(rows, afterId, limit);
    rows = rows.filter((r) => r.id !== 'id-0000');
    return result;
  }, 10);
  assert.deepEqual(data, table(20));
});

test('readAllPages: reports a failed page with the rows read so far', async () => {
  const rows = table(20);
  const result = await readAllPages(
    async (afterId, limit) =>
      afterId === 'id-0009' ? { data: null, error: { message: 'timeout' } } : page(rows, afterId, limit),
    10,
  );
  assert.deepEqual(result, { data: rows.slice(0, 10), error: { message: 'timeout' } });
});

test('readInBatches: splits a long id list, asks for each id once and merges the rows', async () => {
  const ids = table(230).map((r) => r.id);
  const sizes: number[] = [];
  const result = await readInBatches([...ids, ids[0]], async (batch) => {
    sizes.push(batch.length);
    return { data: batch, error: null };
  });
  assert.deepEqual(sizes, [100, 100, 30]);
  assert.deepEqual(result, { data: ids, error: null });
});

test('readInBatches: one failed batch is reported, never passed off as a complete answer', async () => {
  const result = await readInBatches(
    ['a', 'b', 'c'],
    async (batch) =>
      batch[0] === 'b' ? { data: null, error: { message: 'URI too long' } } : { data: batch, error: null },
    1,
  );
  assert.deepEqual(result, { data: ['a', 'c'], error: { message: 'URI too long' } });
});

test('readInBatches: no ids means no request', async () => {
  const result = await readInBatches([], async () => assert.fail('no request expected'));
  assert.deepEqual(result, { data: [], error: null });
});
