export async function mapOrderedWithConcurrency<Item, Result>(
  items: readonly Item[],
  concurrency: number,
  map: (item: Item, index: number) => Promise<Result>,
): Promise<Result[]> {
  if (!Number.isInteger(concurrency) || concurrency < 1) {
    throw new RangeError("concurrency must be a positive integer");
  }
  const results = new Array<Result>(items.length);
  const entries = items.entries();
  let failure: unknown;
  let failureIndex: number | undefined;
  let failed = false;
  const workers = Array.from(
    { length: Math.min(concurrency, items.length) },
    async (): Promise<void> => {
      while (!failed) {
        const next = entries.next();
        if (next.done) return;
        const [index, item] = next.value;
        try {
          results[index] = await map(item, index);
        } catch (cause) {
          if (failureIndex === undefined || index < failureIndex) {
            failure = cause;
            failureIndex = index;
          }
          failed = true;
          throw cause;
        }
      }
    },
  );
  await Promise.allSettled(workers);
  if (failed) throw failure;
  return results;
}
