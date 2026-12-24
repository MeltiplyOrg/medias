// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw/http";
import { setupServer } from "msw/node";
import type { ReactNode } from "react";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vite-plus/test";

import { useLogApiKeys } from "@/lib/queries";

const scope = { isSignedIn: true, workspaceId: "ws-1", brandProfileId: null };
const pages = [
  [{ id: "key-1", name: "First" }],
  [{ id: "key-2", name: "Second" }],
  [{ id: "key-3", name: "Third" }],
];

const server = setupServer(
  http.get("http://localhost:8787/api/v1/api-keys", ({ request }) => {
    const offset = Number(new URL(request.url).searchParams.get("offset") ?? "0");
    return HttpResponse.json({
      items: pages[offset] ?? [],
      has_more: offset < pages.length - 1,
      grantable_permissions: ["logs:read"],
    });
  }),
);

beforeAll(() => {
  server.listen({ onUnhandledFrame: "error" });
});

afterEach(() => {
  cleanup();
});

afterAll(() => {
  server.close();
});

describe("useLogApiKeys", () => {
  it("offers keys from every page as filter options", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(() => useLogApiKeys(scope), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.map((key) => key.name)).toEqual(["First", "Second", "Third"]);
  });
});
