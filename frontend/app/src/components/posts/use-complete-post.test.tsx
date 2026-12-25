// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw/http";
import { setupServer } from "msw/node";
import { useEffect, type ReactNode } from "react";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vite-plus/test";

import { contractSuccessBody } from "@/test/contract-fixtures";
import type { Post } from "@/types";
import { useDayArt } from "./use-complete-post";

const scope = { isSignedIn: true, workspaceId: "workspace", brandProfileId: null };
const basePost = contractSuccessBody<Post>("getPost");
const requested: string[] = [];
const server = setupServer(
  http.get("http://localhost:8787/api/v1/posts/:post_id", ({ params }) => {
    requested.push(String(params.post_id));
    return HttpResponse.json({ ...basePost, id: params.post_id, title: "Fetched" });
  }),
  http.post("/__frontend-telemetry", () => new HttpResponse(null, { status: 204 })),
);

beforeAll(() => {
  server.listen({ onUnhandledFrame: "error" });
});
afterAll(() => {
  server.close();
});
afterEach(cleanup);

const client = new QueryClient();
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);
const integrations = new Map();
const shown = ["beyond-the-first-page"];

describe("posts shown by an opened calendar day", () => {
  it("loads them so their media can be drawn", async () => {
    const { result } = renderHook(
      () => {
        const day = useDayArt(scope, integrations);
        const { showDayPosts } = day;
        useEffect(() => {
          showDayPosts(shown);
        }, [showDayPosts]);
        return day;
      },
      { wrapper },
    );

    await waitFor(() =>
      expect(result.current.dayArt.get("beyond-the-first-page")?.post?.title).toBe("Fetched"),
    );
    expect(requested).toEqual(shown);
  });
});
