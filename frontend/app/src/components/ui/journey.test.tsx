// @vitest-environment jsdom

import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { Journey } from "@medias/ui/journey";

afterEach(cleanup);

const steps = ["draft", "scheduled", "publishing", "published"].map((id) => ({
  id,
  label: id,
  detail: id,
}));

describe("progress line", () => {
  it("fills one continuous path instead of a piece per step", () => {
    const { container } = render(
      <Journey label="Progress" steps={steps} current={2} tone="accent" progress={0.5} />,
    );
    const fills = container.querySelectorAll("[data-journey-fill]");
    expect(fills).toHaveLength(1);
    expect(fills[0]?.closest("[role=tab]")).toBeNull();
  });
});
