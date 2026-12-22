// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw/http";
import { setupServer } from "msw/node";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vite-plus/test";

import { AuthBoundary } from "./auth-boundary";
import * as authClientModule from "@/lib/auth-client";

const futureSessionExpiry = new Date("2099-07-18T16:00:00Z");

function renderBoundary() {
  return render(
    <AuthBoundary>
      <div>authenticated children</div>
    </AuthBoundary>,
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("AuthBoundary", () => {
  it("renders children when session resolves", async () => {
    vi.spyOn(authClientModule.authClient, "getSession").mockResolvedValue({
      session: { id: "sess-1", userId: "user-1", expiresAt: futureSessionExpiry },
      user: { id: "user-1", email: "user@example.com" },
    });

    renderBoundary();
    await waitFor(() => {
      expect(screen.getByText("authenticated children")).toBeInTheDocument();
    });
  });

  it("shows a visible status while session loads", async () => {
    const { promise, resolve } = Promise.withResolvers<unknown>();
    vi.spyOn(authClientModule.authClient, "getSession").mockReturnValue(promise as never);

    renderBoundary();

    expect(screen.getByRole("status")).toHaveTextContent("Loading Medias…");
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("heading")).toBeNull();

    resolve(null);
    await waitFor(() => {
      expect(screen.getByText("authenticated children")).toBeInTheDocument();
    });
  });

  it("keeps a public page free of the workspace layout while the session loads", async () => {
    const { promise, resolve } = Promise.withResolvers<void>();
    const server = setupServer(
      http.all("*", async () => {
        await promise;
        return HttpResponse.json(null);
      }),
    );
    server.listen({ onUnhandledFrame: "error" });
    onTestFinished(() => server.close());

    render(
      <AuthBoundary standalone>
        <div>sign-in form</div>
      </AuthBoundary>,
    );

    expect(screen.getByRole("main")).toContainElement(screen.getByRole("status"));
    expect(screen.queryByRole("navigation")).toBeNull();

    resolve();
    await waitFor(() => {
      expect(screen.getByText("sign-in form")).toBeInTheDocument();
    });
  });
});
