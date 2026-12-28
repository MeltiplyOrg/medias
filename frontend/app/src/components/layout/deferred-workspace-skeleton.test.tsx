// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";

import { DeferredWorkspaceSkeleton } from "./deferred-workspace-skeleton";
import { InsideShellContext } from "./shell-context";

const boot = () => document.querySelector(".ws-boot");
const detailed = () => document.querySelector("[data-measured-skeleton]");

beforeAll(async () => {
  await import("@/components/layout/workspace-loading-skeleton");
});

afterEach(cleanup);

describe("DeferredWorkspaceSkeleton", () => {
  it("builds the detailed skeleton only once a load is slow, and then keeps it", async () => {
    const first = render(<DeferredWorkspaceSkeleton />);
    await act(async () => {});
    expect(boot()).not.toBeNull();
    expect(detailed()).toBeNull();

    await waitFor(() => expect(detailed()).not.toBeNull(), { timeout: 4_000 });
    first.unmount();

    await act(async () => {
      render(<DeferredWorkspaceSkeleton />);
    });
    expect(detailed()).not.toBeNull();
  });

  it("fills only the page when it loads inside the shell, never a second sidebar", () => {
    render(
      <InsideShellContext.Provider value>
        <DeferredWorkspaceSkeleton />
      </InsideShellContext.Provider>,
    );
    expect(boot()).toBeNull();
    expect(detailed()).not.toBeNull();
    expect(document.body).not.toHaveTextContent("Medias");
  });
});
