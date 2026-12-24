// @vitest-environment jsdom
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw/http";
import { setupServer } from "msw/node";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, onTestFinished } from "vite-plus/test";

import { contractSuccessBody } from "@/test/contract-fixtures";
import type { AnalyticsDashboard, AnalyticsRangePreset } from "@/types";
import { useAnalyticsDashboard } from "./queries";

const scope = { isSignedIn: true, workspaceId: "workspace-a", brandProfileId: null };
const dashboard = contractSuccessBody<AnalyticsDashboard>("getAnalyticsDashboard");
const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

function Wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

afterEach(() => {
  cleanup();
  client.clear();
});

describe("Analytics while a range loads", () => {
  it("keeps the previous dashboard, but never across a cache reset", async () => {
    const server = setupServer(http.all("*", () => HttpResponse.json(dashboard)));
    server.listen({ onUnhandledFrame: "error" });
    onTestFinished(() => server.close());

    const view = renderHook(
      ({ range }: { range: AnalyticsRangePreset }) => useAnalyticsDashboard(scope, { range }),
      { wrapper: Wrapper, initialProps: { range: "30d" as AnalyticsRangePreset } },
    );
    await waitFor(() => expect(view.result.current.data).toBeDefined());

    view.rerender({ range: "90d" });
    expect(view.result.current.isPending).toBe(false);
    expect(view.result.current.isPlaceholderData).toBe(true);
    await waitFor(() => expect(view.result.current.isPlaceholderData).toBe(false));

    client.clear();
    view.rerender({ range: "7d" });
    expect(view.result.current.data).toBeUndefined();
    await waitFor(() => expect(view.result.current.data).toBeDefined());
  });
});
