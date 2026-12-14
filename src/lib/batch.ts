/**
 * Supabase sends `.in(column, ids)` in the URL, and the gateway refuses a URL
 * with a few hundred ids (414 URI too long). Use this for any id list that can
 * grow: it asks for the rows in batches and merges them, in id-batch order.
 *
 * A failed batch is logged and skipped, so one bad request does not empty the
 * screen. Each batch is still subject to the API's 1000-row limit.
 */
export const ID_BATCH_SIZE = 100;

type Result<Row> = { data: Row[] | null; error: { message: string } | null };

export async function selectInBatches<Row>(
  ids: string[],
  select: (batch: string[]) => PromiseLike<Result<Row>>,
  size = ID_BATCH_SIZE,
): Promise<Row[]> {
  const unique = [...new Set(ids)];
  const batches: string[][] = [];
  for (let i = 0; i < unique.length; i += size) batches.push(unique.slice(i, i + size));

  const results = await Promise.all(batches.map((batch) => select(batch)));
  return results.flatMap(({ data, error }) => {
    if (error) console.warn('batched select failed', error.message);
    return data ?? [];
  });
}
