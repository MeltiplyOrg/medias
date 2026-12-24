// @vitest-environment jsdom
import { cleanup, render, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { DynamicIsland, DynamicIslandContent } from "@medias/ui/dynamic-island";
import { afterEach, describe, expect, it } from "vite-plus/test";

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(HTMLElement.prototype, "animate");
});

function island(page: string) {
  return (
    <DynamicIsland contained={false}>
      <DynamicIslandContent key={page}>
        <p>{page}</p>
      </DynamicIslandContent>
    </DynamicIsland>
  );
}

describe("the pill between pages", () => {
  it("lets the outgoing controls leave while the next ones arrive", async () => {
    Object.defineProperty(HTMLElement.prototype, "animate", {
      configurable: true,
      value: () => ({ onfinish: null }),
    });
    const view = render(island("Queues"));
    view.rerender(island("Channels"));

    const pill = view.container.querySelector("[data-island]");
    await waitFor(() =>
      expect(pill?.querySelector(":scope > [aria-hidden]")).toHaveTextContent("Queues"),
    );
    expect(view.getByText("Channels")).toBeInTheDocument();
  });

  it("does not clip its controls once it has settled", () => {
    const view = render(island("Channels"));
    expect(view.container.querySelector("[data-island]")).not.toHaveClass("overflow-hidden");
  });
});
