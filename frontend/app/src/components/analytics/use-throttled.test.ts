// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { useThrottled } from "./use-throttled";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it("shows a stream of values at most once per interval and ends on the last one", () => {
  const seen = new Set<number>();
  const { result, rerender } = renderHook(
    ({ value }) => {
      const shown = useThrottled(value, 150);
      seen.add(shown);
      return shown;
    },
    { initialProps: { value: 0 } },
  );
  for (let value = 1; value <= 30; value += 1) {
    rerender({ value });
    act(() => void vi.advanceTimersByTime(16));
  }
  act(() => void vi.advanceTimersByTime(150));

  expect(result.current).toBe(30);
  expect(seen.size).toBeLessThanOrEqual(6);
  expect(seen.size).toBeGreaterThan(2);
});

it("does not make the first change wait out the interval", () => {
  const { result, rerender } = renderHook(({ value }) => useThrottled(value, 150), {
    initialProps: { value: 0 },
  });
  act(() => void vi.advanceTimersByTime(0));
  act(() => void vi.advanceTimersByTime(200));
  rerender({ value: 1 });
  act(() => void vi.advanceTimersByTime(1));

  expect(result.current).toBe(1);
});
