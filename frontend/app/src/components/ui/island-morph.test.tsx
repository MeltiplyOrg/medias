// @vitest-environment jsdom
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { Button } from "@medias/ui/button";
import { DynamicIsland, DynamicIslandContent, DynamicIslandLayer } from "@medias/ui/dynamic-island";
import { DynamicIslandMagnet } from "@medias/ui/dynamic-island-magnet";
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

function layer(active: boolean) {
  return (
    <DynamicIsland>
      <DynamicIslandLayer active={active}>
        <p>Create post</p>
      </DynamicIslandLayer>
    </DynamicIsland>
  );
}

function fadedOut(node: HTMLElement) {
  return new Promise<void>((resolve) => {
    const observer = new MutationObserver(() => {
      if (node.style.opacity !== "0") return;
      observer.disconnect();
      resolve();
    });
    observer.observe(node, { attributeFilter: ["style"] });
  });
}

describe("a layer of the pill", () => {
  it("leaves the layout once it has faded out", async () => {
    const view = render(layer(true));
    view.rerender(layer(false));
    await waitFor(() => expect(view.getByText("Create post")).not.toBeVisible());
  });

  it("stays when it is called back just as its fade ends", async () => {
    const view = render(layer(true));
    const node = view.getByText("Create post").parentElement;
    if (!node) throw new Error("the label sits inside its layer");
    const gone = fadedOut(node);
    view.rerender(layer(false));
    await gone;
    view.rerender(layer(true));
    await waitFor(() => expect(node.style.opacity).toBe("1"));
    expect(view.getByText("Create post")).toBeVisible();
  });
});

describe("the magnetic control", () => {
  it("still takes a click that lands where it rests while it is leaning away", () => {
    let presses = 0;
    const view = render(
      <DynamicIslandMagnet>
        <Button onClick={() => presses++}>Create post</Button>
      </DynamicIslandMagnet>,
    );
    const button = view.getByRole("button", { name: "Create post" });
    const restingSpot = button.parentElement!.parentElement!;

    fireEvent.click(restingSpot);
    expect(presses).toBe(1);
    expect(button).toHaveFocus();

    fireEvent.click(button);
    expect(presses).toBe(2);
  });
});
