// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw/http";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { AppAuthProvider } from "@/components/auth/auth-provider";
import { WorkspaceProvider } from "@/context/workspace.context";
import { authSessionQueryKey } from "@/lib/auth-session";
import { I18nProvider } from "@/lib/i18n";
import { contractSuccessBody } from "@/test/contract-fixtures";
import { TestMemoryRouter } from "@/test/router";
import type { Distribution, Post } from "@/types";
import { PostDetailBody } from "./post-detail-body";
import { toPostRow } from "./post-row";

const server = setupServer(
  http.all("http://localhost:8787/api/*", () => HttpResponse.json({})),
  http.post("/__frontend-telemetry", () => new HttpResponse(null, { status: 204 })),
);

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterAll(() => server.close());
afterEach(cleanup);

const distribution = {
  ...contractSuccessBody<Distribution>("getDistribution"),
  failure: null,
  platform_url: null,
  publication: null,
  scheduled_at: "2026-07-20T10:00:00Z",
};

function renderBody(second: Distribution["status"], onCancelChannel = vi.fn()) {
  const post = contractSuccessBody<Post>("getPost");
  const row = toPostRow(
    {
      ...post,
      attachments: [],
      distributions: [
        {
          ...distribution,
          id: "first",
          platform_account_id: "a",
          platform: "facebook",
          status: "scheduled",
        },
        {
          ...distribution,
          id: "second",
          platform_account_id: "b",
          platform: "threads",
          status: second,
        },
      ],
      queue_membership: null,
      status: "active",
      targets: [],
    },
    new Map(),
  );
  const queryClient = new QueryClient();
  queryClient.setQueryData(authSessionQueryKey, null);
  render(
    <QueryClientProvider client={queryClient}>
      <I18nProvider>
        <AppAuthProvider>
          <WorkspaceProvider>
            <TestMemoryRouter>
              <PostDetailBody post={row} canMutate onCancelChannel={onCancelChannel} />
            </TestMemoryRouter>
          </WorkspaceProvider>
        </AppAuthProvider>
      </I18nProvider>
    </QueryClientProvider>,
  );
}

const channels = () => screen.getByRole("tablist", { name: "Channels" });
const currentStep = (channel: string) =>
  within(screen.getByRole("article", { name: channel }))
    .getAllByRole("tab")
    .find((tab) => tab.getAttribute("aria-current") === "step");

describe("post detail", () => {
  it("shows one channel at a time and switches progress and actions with it", async () => {
    const onCancelChannel = vi.fn();
    renderBody("published", onCancelChannel);
    expect(currentStep("Facebook")).toHaveTextContent("Scheduled");

    fireEvent.click(within(channels()).getByRole("tab", { name: /Threads/ }));

    await waitFor(() => expect(currentStep("Threads")).toHaveTextContent("Published"));
    expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();

    fireEvent.click(within(channels()).getByRole("tab", { name: /Facebook/ }));
    const facebook = await screen.findByRole("article", { name: "Facebook" });
    fireEvent.click(within(facebook).getByRole("button", { name: "Cancel" }));
    expect(onCancelChannel).toHaveBeenCalledExactlyOnceWith(["first"]);
  });

  it.each(["failed", "needs_reconciliation"] as const)(
    "opens on the channel that is %s",
    (status) => {
      renderBody(status);

      expect(screen.getByRole("article", { name: "Threads" })).toBeVisible();
      expect(within(channels()).getByRole("tab", { name: /Threads/ })).toHaveAttribute(
        "aria-selected",
        "true",
      );
    },
  );

  it("tells what happened at the step you pick", async () => {
    renderBody("published");
    const article = screen.getByRole("article", { name: "Facebook" });
    const scheduled = article.querySelector('time[dateTime="2026-07-20T10:00:00Z"]');
    expect(scheduled).not.toBeNull();

    fireEvent.click(within(article).getByRole("tab", { name: "Drafted" }));

    await waitFor(() =>
      expect(article.querySelector('time[dateTime="2026-07-20T10:00:00Z"]')).toBeNull(),
    );
    expect(within(article).getByRole("tab", { name: "Drafted" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });
});
