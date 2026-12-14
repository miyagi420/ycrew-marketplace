import assert from 'node:assert/strict';
import test from 'node:test';

import { selectInBatches } from '../src/lib/batch.ts';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `id-${i}`);

test('selectInBatches: splits a long id list and merges every row in order', async () => {
  const sizes: number[] = [];
  const rows = await selectInBatches(ids(230), async (batch) => {
    sizes.push(batch.length);
    // Later batches answer first: the merged order must not depend on timing.
    await new Promise((done) => setTimeout(done, batch.length === 30 ? 0 : 5));
    return { data: batch.map((id) => ({ id })), error: null };
  });
  assert.deepEqual(sizes, [100, 100, 30]);
  assert.deepEqual(rows.map((r) => r.id), ids(230));
});

test('selectInBatches: asks for each id once, so a repeated id cannot return its row twice', async () => {
  const asked: string[] = [];
  const rows = await selectInBatches(
    ['a', 'b', 'a', 'c', 'b'],
    async (batch) => {
      asked.push(...batch);
      return { data: batch, error: null };
    },
    2,
  );
  assert.deepEqual(asked, ['a', 'b', 'c']);
  assert.deepEqual(rows, ['a', 'b', 'c']);
});

test('selectInBatches: no ids means no request', async () => {
  let calls = 0;
  const rows = await selectInBatches([], async () => {
    calls += 1;
    return { data: [], error: null };
  });
  assert.equal(calls, 0);
  assert.deepEqual(rows, []);
});

test('selectInBatches: a failed batch is logged and the other rows are kept', async (t) => {
  const warn = t.mock.method(console, 'warn', () => {});
  const rows = await selectInBatches(
    ['a', 'b', 'c'],
    async (batch) =>
      batch[0] === 'b' ? { data: null, error: { message: 'URI too long' } } : { data: batch, error: null },
    1,
  );
  assert.deepEqual(rows, ['a', 'c']);
  assert.equal(warn.mock.callCount(), 1);
  assert.match(String(warn.mock.calls[0].arguments[1]), /URI too long/);
});
