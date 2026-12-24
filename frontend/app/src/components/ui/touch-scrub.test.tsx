// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { LineChart } from "@medias/ui/line-chart";

afterEach(cleanup);

describe("scrubbing a chart by touch", () => {
  it("releases the implicit capture so the finger reaches the next points", () => {
    render(
      <LineChart
        label="Views"
        points={[{ key: "a", label: "Mon" }]}
        series={[{ id: "views", values: [1] }]}
        active={null}
        onActiveChange={() => {}}
      />,
    );
    const chart = screen.getByRole("group", { name: "Views" });
    const target = chart.querySelector("span") as HTMLSpanElement;
    const release = vi.fn();
    target.releasePointerCapture = release;

    fireEvent.gotPointerCapture(target, { pointerId: 7 });

    expect(release).toHaveBeenCalledWith(7);
    expect(chart).toHaveClass("touch-pan-y");
  });
});
