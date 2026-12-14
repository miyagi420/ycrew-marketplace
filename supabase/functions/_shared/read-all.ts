/**
 * Reads that must not lose rows to the API's limits. Pure: no imports, so it
 * runs identically in Deno, Node, and Metro (like score.ts).
 *
 * Both answer like Supabase does, `{ data, error }`. After an error `data`
 * holds only part of the rows, so the caller decides: the Edge Function fails,
 * the app shows what it has.
 */

/** A URL with a few hundred ids is refused by the gateway (414 URI too long). */
export const ID_BATCH_SIZE = 100;
/** The API never returns more rows than this (`max_rows`), and does not say so. */
export const PAGE_SIZE = 1000;

/** Sorts before every real id, so it starts the first page. */
const BEFORE_FIRST_ID = '00000000-0000-0000-0000-000000000000';

type ReadError = { message: string };
type Result<Row> = { data: Row[] | null; error: ReadError | null };
type AllRows<Row> = { data: Row[]; error: ReadError | null };

/**
 * Every row of a query, one page at a time. `selectPage` must return the rows
 * with an id after `afterId`, in id order, at most `limit` of them:
 * `.gt('id', afterId).order('id').limit(limit)`. Continuing from an id instead
 * of a row count means rows added or removed meanwhile cannot shift a page.
 */
export async function readAllPages<Row extends { id: string }>(
  selectPage: (afterId: string, limit: number) => PromiseLike<Result<Row>>,
  limit = PAGE_SIZE,
): Promise<AllRows<Row>> {
  const rows: Row[] = [];
  let afterId = BEFORE_FIRST_ID;
  for (;;) {
    const { data, error } = await selectPage(afterId, limit);
    if (error) return { data: rows, error };
    const page = data ?? [];
    rows.push(...page);
    if (page.length < limit) return { data: rows, error: null };
    afterId = page[page.length - 1].id;
  }
}

/** The rows for a list of ids of any length, for `.in(column, ids)` queries. */
export async function readInBatches<Row>(
  ids: string[],
  selectBatch: (batch: string[]) => PromiseLike<Result<Row>>,
  size = ID_BATCH_SIZE,
): Promise<AllRows<Row>> {
  const unique = [...new Set(ids)];
  const batches: string[][] = [];
  for (let i = 0; i < unique.length; i += size) batches.push(unique.slice(i, i + size));

  const results = await Promise.all(batches.map((batch) => selectBatch(batch)));
  return {
    data: results.flatMap(({ data }) => data ?? []),
    error: results.find(({ error }) => error)?.error ?? null,
  };
}
