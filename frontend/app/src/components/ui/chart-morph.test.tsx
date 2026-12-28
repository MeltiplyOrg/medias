// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { BarChart } from "@medias/ui/bar-chart";
import { LineChart } from "@medias/ui/line-chart";
import { morphPath } from "@medias/ui/morph-path";
import { Sparkline } from "@medias/ui/sparkline";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

afterEach(cleanup);

const series = (count: number) => Array.from({ length: count }, (_, index) => (index % 3) * 7 + 1);

function commands(container: HTMLElement): number[] {
  return [...container.querySelectorAll("path")].map(
    (path) => path.getAttribute("d")?.match(/[ML]/g)?.length ?? 0,
  );
}

describe("charts keep one path shape so data changes can morph", () => {
  it("draws the same sparkline commands for any number of values", () => {
    const shapes = [2, 5, 30].map((count) => {
      const view = render(<Sparkline values={series(count)} />);
      const shape = commands(view.container);
      cleanup();
      return shape;
    });
    expect(new Set(shapes.map(String)).size).toBe(1);
  });

  it("draws the same line chart commands for any number of points", () => {
    const shapes = [2, 5, 30].map((count) => {
      const values = series(count);
      const points = values.map((_, index) => ({ key: String(index), label: String(index) }));
      const view = render(
        <LineChart
          label="Views"
          points={points}
          series={[{ id: "views", values }]}
          active={null}
          onActiveChange={() => {}}
          format={String}
        />,
      );
      const shape = commands(view.container);
      cleanup();
      return shape;
    });
    expect(new Set(shapes.map(String)).size).toBe(1);
  });
});

describe("chart lines are curves through the measurements", () => {
  const points = [
    { x: 0, y: 90 },
    { x: 10, y: 80 },
    { x: 20, y: 20 },
    { x: 30, y: 20 },
  ];
  const drawn = morphPath(points, 31)
    .split(/[ML] /)
    .filter(Boolean)
    .map((pair) => pair.trim().split(" ").map(Number));
  const heightAt = (x: number) => drawn[x]?.[1] ?? Number.NaN;

  it("passes through every measurement without overshooting between them", () => {
    expect([0, 10, 20, 30].map(heightAt)).toEqual([90, 80, 20, 20]);
    expect(drawn.every(([, y = 0]) => y >= 20 && y <= 90)).toBe(true);
  });

  it("bends between measurements instead of joining them with straight segments", () => {
    expect(Math.abs(heightAt(5) - 85)).toBeGreaterThan(0.5);
    expect(Math.abs(heightAt(15) - 50)).toBeGreaterThan(0.5);
  });
});

describe("a touch reading stays after the finger lifts", () => {
  it("resets when a mouse leaves but not when a touch ends", () => {
    const onActiveChange = vi.fn();
    render(
      <LineChart
        label="Views"
        points={[{ key: "a", label: "a" }]}
        series={[{ id: "views", values: [1] }]}
        active={0}
        onActiveChange={onActiveChange}
      />,
    );
    const plot = screen.getByRole("group", { name: "Views" });
    fireEvent.pointerLeave(plot, { pointerType: "touch" });
    expect(onActiveChange).not.toHaveBeenCalled();
    fireEvent.pointerLeave(plot, { pointerType: "mouse" });
    expect(onActiveChange).toHaveBeenCalledWith(null);
  });
});

describe("count columns", () => {
  const points = ["a", "b", "c"].map((key) => ({ key, label: key }));
  const stacked = [
    { id: "errors", tone: "red" as const, values: [0, 1, 0] },
    { id: "events", values: [4, 7, 0] },
  ];

  it("stacks the series into one column per point, sized against the busiest", () => {
    const view = render(
      <BarChart
        label="Events"
        points={points}
        series={stacked}
        active={null}
        onActiveChange={vi.fn()}
      />,
    );
    const columns = [...view.container.querySelectorAll<HTMLElement>("[data-bar]")];
    expect(columns.map((column) => column.dataset.bar)).toEqual(["4", "8", "0"]);
    expect(columns.map((column) => column.style.getPropertyValue("--column"))).toEqual([
      "50%",
      "100%",
      "0%",
    ]);
    expect(
      [...(columns[1]?.children ?? [])].map((part) => part.getAttribute("data-series")),
    ).toEqual(["errors", "events"]);
  });

  it("selects the read column by click or Enter", () => {
    const onSelect = vi.fn();
    const view = render(
      <BarChart
        label="Events"
        points={points}
        series={stacked}
        active={1}
        onActiveChange={vi.fn()}
        onSelect={onSelect}
      />,
    );
    fireEvent.keyDown(screen.getByRole("group", { name: "Events" }), { key: "Enter" });
    const last = view.container.querySelector("[data-point='2']");
    if (last) fireEvent.click(last);
    expect(onSelect.mock.calls).toEqual([[1], [2]]);
  });
});
