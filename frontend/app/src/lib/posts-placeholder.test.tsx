// @vitest-environment jsdom
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw/http";
import { setupServer } from "msw/node";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, onTestFinished } from "vite-plus/test";

import { contractSuccessBody } from "@/test/contract-fixtures";
import type { Post } from "@/types";
import { usePosts } from "./queries";

const scope = { isSignedIn: true, workspaceId: "workspace-a", brandProfileId: null };
const fixture = contractSuccessBody<Post>("getPost");
const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

function posts(count: number): Post[] {
  return Array.from({ length: count }, (_, index) => ({
    ...fixture,
    id: `post-${count}-${index}`,
    status: "draft",
    attachments: [],
    distributions: [],
  }));
}

function Wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

afterEach(() => {
  cleanup();
  client.clear();
});

describe("Posts while a filter loads", () => {
  it("keeps the previous Posts, but never across a cache reset", async () => {
    let release = () => {};
    const server = setupServer(
      http.all("*", async ({ request }) => {
        const filtered = new URL(request.url).searchParams.has("brand_profile_id");
        if (filtered)
          await new Promise<void>((resolve) => {
            release = resolve;
          });
        return HttpResponse.json({
          posts: posts(filtered ? 1 : 2),
          has_more: false,
          limit: 60,
          offset: 0,
        });
      }),
    );
    server.listen({ onUnhandledFrame: "error" });
    onTestFinished(() => server.close());

    const view = renderHook(
      ({ profile }: { profile?: string }) =>
        usePosts(scope, profile ? { brand_profile_id: profile } : undefined),
      { wrapper: Wrapper, initialProps: {} },
    );
    await waitFor(() => expect(view.result.current.data).toHaveLength(2));

    view.rerender({ profile: "profile-b" });
    expect(view.result.current.isPlaceholderData).toBe(true);
    expect(view.result.current.data).toHaveLength(2);
    await waitFor(() => {
      release();
      expect(view.result.current.data).toHaveLength(1);
    });
    expect(view.result.current.isPlaceholderData).toBe(false);

    client.clear();
    view.rerender({ profile: "profile-c" });
    expect(view.result.current.data).toBeUndefined();
    expect(view.result.current.isPending).toBe(true);
    release();
  });
});
