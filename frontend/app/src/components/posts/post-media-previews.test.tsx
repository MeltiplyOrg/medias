// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw/http";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vite-plus/test";

import { AppAuthProvider } from "@/components/auth/auth-provider";
import { I18nProvider } from "@/lib/i18n";
import { contractSuccessBody } from "@/test/contract-fixtures";
import type { Post } from "@/types";
import { CalendarDateDetailDialog } from "./calendar-date-detail-dialog";
import { PostCard } from "./post-card";
import { usePostDetailSurface } from "./post-detail-surface";
import { toPostRow } from "./post-row";
import type { PostRow } from "./types";

const assetId = "00000000-0000-4000-8000-000000000101";
const signedPreviewUrl = "https://media.example.test/preview.png?signature=valid";
const PREVIEW_IMAGE = 'img.object-cover:not([src^="data:"])';
const server = setupServer(
  http.get("http://localhost:8787/api/auth/get-session", () =>
    HttpResponse.json({
      session: { expiresAt: "2099-01-01T00:00:00.000Z", id: "session-1", userId: "user-1" },
      user: { email: "user@example.com", id: "user-1" },
    }),
  ),
  http.get(`http://localhost:8787/api/v1/assets/${assetId}/preview-url`, () =>
    HttpResponse.json({ expires_at: "2026-01-01T01:00:00.000Z", url: signedPreviewUrl }),
  ),
  http.post(
    "http://localhost:3000/__frontend-telemetry",
    () => new HttpResponse(null, { status: 204 }),
  ),
);

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterAll(() => server.close());
afterEach(() => {
  cleanup();
  server.resetHandlers();
});

function row(options: { channels?: boolean } = {}): PostRow {
  const post = contractSuccessBody<Post>("getPost");
  return toPostRow(
    options.channels === false ? { ...post, distributions: [], targets: [] } : post,
    new Map(),
  );
}

function renderWithProviders(node: React.ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <I18nProvider>
        <AppAuthProvider>{node}</AppAuthProvider>
      </I18nProvider>
    </QueryClientProvider>,
  );
}

function Detail({ post }: { post: PostRow }) {
  const surface = usePostDetailSurface({
    post,
    canMutate: false,
    canDelete: false,
    onClose: () => {},
  });
  return surface?.body;
}

async function expectSignedImage(container: HTMLElement, alt?: string) {
  if (alt) {
    expect(await screen.findByAltText(alt)).toHaveAttribute("src", signedPreviewUrl);
    return;
  }
  await waitFor(() =>
    expect(container.querySelector(PREVIEW_IMAGE)).toHaveAttribute("src", signedPreviewUrl),
  );
}

describe("ready attachment previews", () => {
  it("renders the signed preview in Post details", async () => {
    const view = renderWithProviders(<Detail post={row({ channels: false })} />);
    await expectSignedImage(view.container, "Launch image");
  });

  it("renders the signed preview on a Post card", async () => {
    const view = renderWithProviders(
      <PostCard
        post={row()}
        postId="post-1"
        profileName="Alpha Brand"
        selected={false}
        canMutate={false}
        canDelete={false}
        onEdit={() => {}}
        onDelete={() => {}}
        onToggleSelection={() => {}}
        onViewDetails={() => {}}
      />,
    );
    await expectSignedImage(view.container);
  });

  it("renders the signed preview in the calendar day detail", async () => {
    const view = renderWithProviders(
      <CalendarDateDetailDialog
        selectedDate={new Date(2026, 0, 1)}
        posts={[row()]}
        canMutate={false}
        canSchedule={false}
        onClose={() => {}}
        onEdit={() => {}}
        onDelete={() => {}}
        onScheduleNew={() => {}}
        onViewDetails={() => {}}
        selectedIds={new Set()}
        onToggleSelection={() => {}}
        onSetSelection={() => {}}
      />,
    );
    await expectSignedImage(view.container);
  });

  it("fails closed when the signed preview URL is refused", async () => {
    server.use(
      http.get(`http://localhost:8787/api/v1/assets/${assetId}/preview-url`, () =>
        HttpResponse.json(
          {
            error: {
              code: "media_url_invalid",
              details: [],
              message: "The media URL is invalid or has expired.",
              request_id: "req_test",
              retryable: false,
            },
          },
          { status: 403 },
        ),
      ),
    );
    const view = renderWithProviders(
      <PostCard
        post={row()}
        postId="post-1"
        profileName="Alpha Brand"
        selected={false}
        canMutate={false}
        canDelete={false}
        onEdit={() => {}}
        onDelete={() => {}}
        onToggleSelection={() => {}}
        onViewDetails={() => {}}
      />,
    );

    await waitFor(() => expect(view.container.querySelector(PREVIEW_IMAGE)).toBeNull());
    expect(view.container.querySelector("svg")).not.toBeNull();
  });
});
