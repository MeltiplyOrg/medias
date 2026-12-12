import { describe, expect, it } from "vite-plus/test";

import { mapOrderedWithConcurrency } from "../src/concurrency";

describe("mapOrderedWithConcurrency", () => {
  it("rejects a non-positive concurrency bound", async () => {
    await expect(mapOrderedWithConcurrency([1], 0, async (item) => item)).rejects.toBeInstanceOf(
      RangeError,
    );
  });

  it("preserves input order while bounding concurrent work", async () => {
    let running = 0;
    let maximum = 0;

    const result = await mapOrderedWithConcurrency([0, 1, 2, 3, 4, 5], 3, async (item) => {
      running += 1;
      maximum = Math.max(maximum, running);
      await new Promise((resolve) => {
        setTimeout(resolve, 5 - item);
      });
      running -= 1;
      return item * 2;
    });

    expect(result).toEqual([0, 2, 4, 6, 8, 10]);
    expect(maximum).toBe(3);
  });

  it("does not start new work after a failure", async () => {
    const failure = new Error("failed");
    const started: number[] = [];

    await expect(
      mapOrderedWithConcurrency([0, 1, 2, 3, 4], 2, async (item) => {
        started.push(item);
        if (item === 0) throw failure;
        await new Promise((resolve) => {
          setTimeout(resolve, 0);
        });
        return item;
      }),
    ).rejects.toBe(failure);
    expect(started).toEqual([0, 1]);
  });

  it("throws the earliest input failure", async () => {
    const earliestInput = new Error("earliest input");
    const earlierCompletion = new Error("earlier completion");

    await expect(
      mapOrderedWithConcurrency([0, 1], 2, async (item) => {
        await new Promise((resolve) => {
          setTimeout(resolve, item === 0 ? 10 : 0);
        });
        throw item === 0 ? earliestInput : earlierCompletion;
      }),
    ).rejects.toBe(earliestInput);
  });
});
