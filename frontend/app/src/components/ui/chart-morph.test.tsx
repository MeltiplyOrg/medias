// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LineChart } from "@medias/ui/line-chart";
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
