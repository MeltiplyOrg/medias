// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw/http";
import { setupServer } from "msw/node";
import type { ReactNode } from "react";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vite-plus/test";
import type { components } from "@meltiply/contracts/schema";

import { queryKeys, useInstallation } from "./queries";

type InstallationSummary = components["schemas"]["InstallationSummary"];

interface InstallationFixtureState {
  installation: InstallationSummary | null;
}

const state: InstallationFixtureState = { installation: null };
const server = setupServer(
  http.get("http://localhost:8787/api/v1/installation", () =>
    HttpResponse.json(state.installation),
  ),
);

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function installationOf(name: string): InstallationSummary {
  return {
    installation_owner_user_id: "user-1",
    invitations_pending: 0,
    members_active: 1,
    seat_limit: 10,
    seats_used: 1,
    workspace: {
      created_at: "2026-01-01T00:00:00.000Z",
      id: "ws-1",
      name,
      role: "admin",
      slug: "workspace",
      updated_at: "2026-01-02T00:00:00.000Z",
    },
  };
}

function wrapperFor(queryClient: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  };
}

describe("useInstallation workspace identity freshness", () => {
  it("refetches on mount and synchronizes workspace identity caches", async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(queryKeys.myWorkspaces(), [
      {
        created_at: "2026-01-01T00:00:00.000Z",
        id: "ws-1",
        name: "Stale workspace",
        role: "admin",
        slug: "workspace",
        updated_at: "2026-01-01T00:00:00.000Z",
      },
    ]);
    queryClient.setQueryData(queryKeys.currentUser(), {
      active_organization: {
        id: "ws-1",
        name: "Stale workspace",
        role: "admin",
        slug: "workspace",
      },
    });
    state.installation = installationOf("Fresh workspace");
    const scope = { brandProfileId: null, isSignedIn: true, workspaceId: "ws-1" };
    const first = renderHook(() => useInstallation(scope, "ws-1"), {
      wrapper: wrapperFor(queryClient),
    });

    await waitFor(() =>
      expect(
        queryClient.getQueryData<{ name: string }[]>(queryKeys.myWorkspaces())?.[0]?.name,
      ).toBe("Fresh workspace"),
    );
    expect(
      queryClient.getQueryData<{ active_organization: { name: string } }>(queryKeys.currentUser())
        ?.active_organization.name,
    ).toBe("Fresh workspace");
    first.unmount();

    state.installation = installationOf("Newer workspace");
    renderHook(() => useInstallation(scope, "ws-1"), { wrapper: wrapperFor(queryClient) });

    await waitFor(() =>
      expect(
        queryClient.getQueryData<{ name: string }[]>(queryKeys.myWorkspaces())?.[0]?.name,
      ).toBe("Newer workspace"),
    );
  });
});
