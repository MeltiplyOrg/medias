// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw/http";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vite-plus/test";
import { writeCookieConsent } from "@medias/ui/cookie-consent";

import { createAppQueryClient } from "@/app/query-client";
import { authSessionQueryKey } from "@/lib/auth-session";
import { queryKeys } from "@/lib/queries";
import { routeTree } from "@/routeTree.gen";

const authServer = setupServer(
  http.all("http://localhost:8787/api/*", ({ request }) => {
    const pathname = new URL(request.url).pathname;
    if (pathname.endsWith("/posts")) return HttpResponse.json({ has_more: false, posts: [] });
    if (pathname.endsWith("/users/me"))
      return HttpResponse.json({
        active_organization: { id: "org-1", name: "Shared Studio", role: "admin", slug: "shared" },
        avatar_url: null,
        created_at: "2026-01-01T00:00:00.000Z",
        display_name: "User",
        email: "user@example.com",
        id: "user-1",
        is_installation_owner: false,
        updated_at: "2026-01-01T00:00:00.000Z",
      });
    if (pathname.endsWith("/brand-profiles")) return HttpResponse.json({ profiles: [] });
    if (pathname.endsWith("/platforms")) return HttpResponse.json({ accounts: [] });
    if (pathname.endsWith("/workspaces")) return HttpResponse.json({ workspaces: [] });
    if (pathname.endsWith("/publishing-preferences")) return HttpResponse.json({});
    return HttpResponse.json({});
  }),
  http.post("/__frontend-telemetry", () => new HttpResponse(null, { status: 204 })),
);

beforeAll(() => {
  authServer.listen({ onUnhandledFrame: "error" });
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.cookie = "medias-consent=; Path=/; Max-Age=0";
  authServer.resetHandlers();
});

afterAll(() => {
  authServer.close();
});

const queueWorkspaceId = "123e4567-e89b-42d3-a456-426614174010";
const queueAlphaProfileId = "123e4567-e89b-42d3-a456-426614174001";
const queueBetaProfileId = "123e4567-e89b-42d3-a456-426614174002";

function routeBrandProfile(id: string, name: string) {
  return {
    id,
    org_id: queueWorkspaceId,
    name,
    description: null,
    color: "blue",
    deleted_at: null,
    purge_at: null,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  };
}

function routeQueue(id: string, brandProfileId: string, name: string, timezone: string) {
  return {
    id,
    brand_profile_id: brandProfileId,
    name,
    timezone,
    slots: [{ weekday: 1, time: "09:00" }],
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  };
}

const routeQueues = [
  routeQueue("123e4567-e89b-42d3-a456-426614174000", queueAlphaProfileId, "Weekly", "UTC"),
  routeQueue(
    "223e4567-e89b-42d3-a456-426614174000",
    queueBetaProfileId,
    "Launch",
    "Asia/Kathmandu",
  ),
];

function useQueueWorkspace(
  profiles = [
    routeBrandProfile(queueAlphaProfileId, "Alpha"),
    routeBrandProfile(queueBetaProfileId, "Beta"),
  ],
  queues = routeQueues,
) {
  const listedProfiles: (string | null)[] = [];
  const detailRequests: string[] = [];
  authServer.use(
    http.get("http://localhost:8787/api/v1/brand-profiles", () => {
      return HttpResponse.json({ profiles });
    }),
    http.get("http://localhost:8787/api/v1/workspaces", () =>
      HttpResponse.json({
        workspaces: [
          {
            id: queueWorkspaceId,
            name: "Shared Studio",
            slug: "shared",
            role: "admin",
            is_personal: false,
            created_at: "2026-01-01T00:00:00.000Z",
            updated_at: "2026-01-01T00:00:00.000Z",
          },
        ],
      }),
    ),
    http.get("http://localhost:8787/api/v1/queues", ({ request }) => {
      const brandProfileId = new URL(request.url).searchParams.get("brand_profile_id");
      listedProfiles.push(brandProfileId);
      return HttpResponse.json({
        items: queues.filter((queue) => queue.brand_profile_id === brandProfileId),
        next_cursor: null,
      });
    }),
    http.get("http://localhost:8787/api/v1/queues/:queueId", ({ params }) => {
      const queueId = String(params.queueId);
      detailRequests.push(queueId);
      const queue = queues.find((entry) => entry.id === queueId);
      if (queue) return HttpResponse.json(queue);
      return HttpResponse.json(
        {
          error: {
            code: "not_found",
            message: "The Queue was not found in this Brand Profile.",
            request_id: "queue-route-test",
            retryable: false,
            details: [],
          },
        },
        { status: 404 },
      );
    }),
  );
  return { detailRequests, listedProfiles };
}

async function renderApplicationRoute(pathname: string) {
  const location = await loadLocation(pathname);
  render(
    <QueryClientProvider client={location.queryClient}>
      <RouterProvider router={location.router} />
    </QueryClientProvider>,
  );
  return location;
}

async function chooseWorkspaceProfile(name: string) {
  fireEvent.click(
    within(await screen.findByRole("banner")).getByRole("button", { name: "Search and jump to" }),
  );
  const input = await screen.findByRole("combobox", { name: "Search pages and Brand Profiles" });
  fireEvent.change(input, { target: { value: name } });
  fireEvent.click(await screen.findByRole("option", { name }));
}

async function loadLocation(pathname: string, options: { signedIn?: boolean } = {}) {
  const queryClient = createAppQueryClient();
  queryClient.setQueryData(
    authSessionQueryKey,
    options.signedIn === false
      ? null
      : {
          user: { id: "user-1", email: "user@example.com", name: "User" },
          session: { id: "session-1" },
        },
  );
  queryClient.setQueryData(queryKeys.currentUser(), {
    active_organization: { id: "org-1", name: "Shared Studio", role: "admin", slug: "shared" },
    avatar_url: null,
    created_at: "2026-01-01T00:00:00.000Z",
    display_name: "User",
    email: "user@example.com",
    id: "user-1",
    is_installation_owner: false,
    updated_at: "2026-01-01T00:00:00.000Z",
  });
  const router = createRouter({
    context: { queryClient },
    history: createMemoryHistory({ initialEntries: [pathname] }),
    routeTree,
  });
  await act(() => router.load());
  return {
    href: router.state.location.href,
    pathname: router.state.location.pathname,
    queryClient,
    routeIds: router.state.matches.map((match) => match.routeId),
    router,
  };
}

describe("application routes", () => {
  it("redirects / to Posts", async () => {
    const location = await loadLocation("/");
    render(
      <QueryClientProvider client={location.queryClient}>
        <RouterProvider router={location.router} />
      </QueryClientProvider>,
    );
    await waitFor(() => expect(location.router.state.location.pathname).toBe("/posts"));
    expect(location.router.state.matches.map((match) => match.routeId)).toContain(
      "/_authenticated/posts",
    );
  });

  it.each(["/missing", "/missing/deep", "/posts/unknown", "/settings/unknown"])(
    "explains that %s was not found",
    async (pathname) => {
      const location = await loadLocation(pathname);
      render(
        <QueryClientProvider client={location.queryClient}>
          <RouterProvider router={location.router} />
        </QueryClientProvider>,
      );

      expect(location.router.state.location.pathname).toBe(pathname);
      expect(await screen.findByRole("heading", { name: "Page not found" })).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Go to Posts" })).toHaveAttribute("href", "/posts");
      expect(document.title).toBe("Page not found — Medias");
    },
  );

  it("restores the base document title when leaving the not-found page", async () => {
    const location = await loadLocation("/missing");
    const view = render(
      <QueryClientProvider client={location.queryClient}>
        <RouterProvider router={location.router} />
      </QueryClientProvider>,
    );

    expect(await screen.findByRole("heading", { name: "Page not found" })).toBeInTheDocument();
    expect(document.title).toBe("Page not found — Medias");

    view.unmount();

    expect(document.title).toBe("Medias");
  });

  it("canonicalizes workspace route casing", async () => {
    const location = await loadLocation("/POSTS?status=draft#fragment");
    render(
      <QueryClientProvider client={location.queryClient}>
        <RouterProvider router={location.router} />
      </QueryClientProvider>,
    );

    await waitFor(() => expect(location.router.state.location.pathname).toBe("/posts"));
    expect(location.router.state.location.search).toEqual({ status: "draft" });
    expect(location.router.state.location.href).toBe("/posts?status=draft#fragment");
    expect(location.router.state.matches.map((match) => match.routeId)).toContain(
      "/_authenticated/posts",
    );
  });

  it.each(["/sign-in", "/sign-in/callback"])("keeps %s on the sign-in route", async (pathname) => {
    const location = await loadLocation(pathname);
    expect(location.pathname).toBe(pathname);
    expect(location.routeIds.some((routeId) => routeId.startsWith("/sign-in"))).toBe(true);
  });

  it("canonicalizes /sign-up to sign-in while preserving its redirect", async () => {
    const location = await loadLocation("/sign-up?redirect=%2Fposts%3Fstatus%3Ddraft");

    await waitFor(() => expect(location.router.state.location.pathname).toBe("/sign-in"));
    expect(location.router.state.location.search).toEqual({ redirect: "/posts?status=draft" });
  });

  it("validates the sign-in redirect and link state", async () => {
    const location = await loadLocation("/sign-in?redirect=%2Fdevice&error");
    expect(location.router.state.matches.at(-1)?.search).toEqual({
      error: true,
      redirect: "/device",
    });
  });

  it("opens the checkout return address as the Billing section of Settings", async () => {
    const location = await loadLocation("/settings/billing?checkout_id=checkout-1");
    expect(location.router.state.location.href).toBe("/settings?section=billing");
  });

  it("redirects an unauthenticated workspace load to sign-in with its destination", async () => {
    let sessionReads = 0;
    authServer.use(
      http.get("http://localhost:8787/api/auth/setup-status", () =>
        HttpResponse.json({ initialized: true, deploymentMode: "selfhost" }),
      ),
      http.post("http://localhost:8787/api/auth/sign-in/email", () =>
        HttpResponse.json({
          token: "fresh-token",
          user: { id: "user-1", email: "user@example.com", name: "User" },
        }),
      ),
      http.get("http://localhost:8787/api/auth/get-session", () => {
        sessionReads += 1;
        return HttpResponse.json({});
      }),
    );
    const location = await loadLocation("/posts?status=draft", { signedIn: false });
    expect(location.pathname).toBe("/sign-in");
    expect(location.router.state.location.search).toEqual({ redirect: "/posts?status=draft" });
    expect(sessionReads).toBeGreaterThan(0);
  });

  it("signs in cleanly after a cached signed-out session", async () => {
    let sessionReads = 0;
    authServer.use(
      http.get("http://localhost:8787/api/auth/setup-status", () =>
        HttpResponse.json({ initialized: true, deploymentMode: "selfhost" }),
      ),
      http.post("http://localhost:8787/api/auth/sign-in/email", () =>
        HttpResponse.json({
          token: "fresh-token",
          user: { id: "user-1", email: "user@example.com", name: "User" },
        }),
      ),
      http.get("http://localhost:8787/api/auth/get-session", () => {
        sessionReads += 1;
        return HttpResponse.json({
          session: {
            expiresAt: "2099-01-01T00:00:00.000Z",
            id: "session-1",
            userId: "user-1",
          },
          user: { id: "user-1", email: "user@example.com", name: "User" },
        });
      }),
    );
    const queryClient = new QueryClient();
    queryClient.setQueryData(authSessionQueryKey, null);
    queryClient.setQueryData(queryKeys.currentUser(), {
      id: "user-1",
      email: "user@example.com",
      name: "User",
      is_installation_owner: false,
    });
    const router = createRouter({
      context: { queryClient },
      history: createMemoryHistory({
        initialEntries: ["/sign-in?redirect=%2Fposts%3Fstatus%3Ddraft"],
      }),
      routeTree,
    });
    await act(() => router.load());
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );

    await screen.findByRole("button", { name: "Sign in" });
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "user@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "correct-password" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/posts"));
    expect(router.state.location.search).toEqual({ status: "draft" });
    expect(router.state.location.pathname).not.toBe("/sign-in");
    await waitFor(() => expect(sessionReads).toBeGreaterThan(0));
  });

  it("clears user A private cache when signing in as user B through a fresh auth boundary", async () => {
    authServer.use(
      http.get("http://localhost:8787/api/auth/setup-status", () =>
        HttpResponse.json({ initialized: true, deploymentMode: "selfhost" }),
      ),
      http.post("http://localhost:8787/api/auth/sign-in/email", () =>
        HttpResponse.json({
          token: "user-b-token",
          user: { id: "user-2", email: "b@example.com", name: "User B" },
        }),
      ),
      http.get("http://localhost:8787/api/auth/get-session", () =>
        HttpResponse.json({
          session: {
            expiresAt: "2099-01-01T00:00:00.000Z",
            id: "session-2",
            userId: "user-2",
          },
          user: { id: "user-2", email: "b@example.com", name: "User B" },
        }),
      ),
      http.get("http://localhost:8787/api/v1/users/me", () =>
        HttpResponse.json({
          active_organization: {
            id: "org-2",
            name: "User B Studio",
            role: "admin",
            slug: "user-b",
          },
          avatar_url: null,
          created_at: "2026-01-01T00:00:00.000Z",
          display_name: "User B",
          email: "b@example.com",
          id: "user-2",
          is_installation_owner: false,
          updated_at: "2026-01-01T00:00:00.000Z",
        }),
      ),
    );
    const queryClient = new QueryClient();
    queryClient.setQueryData(authSessionQueryKey, {
      session: { id: "session-1", userId: "user-1" },
      user: { id: "user-1", email: "a@example.com", name: "User A" },
    });
    queryClient.setQueryData(queryKeys.currentUser(), {
      active_organization: { id: "org-1", name: "User A Studio", role: "admin", slug: "user-a" },
      avatar_url: null,
      created_at: "2026-01-01T00:00:00.000Z",
      display_name: "User A",
      email: "a@example.com",
      id: "user-1",
      is_installation_owner: false,
      updated_at: "2026-01-01T00:00:00.000Z",
    });
    queryClient.setQueryData(["posts"], { owner: "user-1" });
    const cachedBefore = JSON.stringify(
      queryClient
        .getQueryCache()
        .getAll()
        .map((query) => query.state.data),
    );
    expect(cachedBefore).toContain("user-1");
    const router = createRouter({
      context: { queryClient },
      history: createMemoryHistory({ initialEntries: ["/sign-in"] }),
      routeTree,
    });
    await act(() => router.load());
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );

    await screen.findByRole("button", { name: "Sign in" });
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "b@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "correct-password" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/posts"));
    await waitFor(() =>
      expect(queryClient.getQueryData(queryKeys.currentUser())).toMatchObject({ id: "user-2" }),
    );
    const cachedAfter = JSON.stringify(
      queryClient
        .getQueryCache()
        .getAll()
        .map((query) => query.state.data),
    );
    expect(cachedAfter).not.toContain("user-1");
    expect(cachedAfter).not.toContain("a@example.com");
  });

  it("validates draft search for the Posts loader and rejects other status values", async () => {
    const draft = await loadLocation("/posts?status=draft");
    const draftMatch = draft.router.state.matches.find(
      (match) => match.routeId === "/_authenticated/posts",
    );
    expect(draftMatch?.search.status).toBe("draft");
    expect(draftMatch?.loaderDeps).toEqual({ status: "draft" });

    const all = await loadLocation("/posts?status=published");
    const allMatch = all.router.state.matches.find(
      (match) => match.routeId === "/_authenticated/posts",
    );
    expect(allMatch?.search.status).toBe("published");
    expect(allMatch?.loaderDeps).toEqual({ status: undefined });
  });

  it("matches channel connection outside the authenticated workspace shell", async () => {
    const location = await loadLocation("/channels/connect?selection_id=ticket-1");
    expect(location.pathname).toBe("/channels/connect");
    expect(location.routeIds).toContain("/channels/connect");
    expect(location.routeIds).not.toContain("/_authenticated");
  });
  it("resolves a linked queue in another Brand Profile on a fresh load", async () => {
    const network = useQueueWorkspace();
    const linked = routeQueues[1];

    await renderApplicationRoute(`/queues?queue_id=${linked.id}&date=2028-02-29&period=month`);

    const button = await screen.findByRole("button", { name: "Launch" });
    await waitFor(() => expect(button).toHaveAttribute("aria-pressed", "true"));
    expect(network.listedProfiles).toContain(queueBetaProfileId);
    expect(screen.getByRole("group", { name: "Alpha" })).toBeInTheDocument();
    expect(screen.queryByText(/linked Queue is no longer available/)).not.toBeInTheDocument();
    expect(network.detailRequests).not.toContain(linked.id);
  });

  it("leaves a selected Brand Profile for the linked queue's own", async () => {
    const network = useQueueWorkspace();
    const linked = routeQueues[1];
    writeCookieConsent({ functional: true });
    localStorage.setItem("medias.selected-brand-profile.user-1.personal", queueAlphaProfileId);

    await renderApplicationRoute(`/queues?queue_id=${linked.id}&date=2028-02-29&period=month`);

    await waitFor(() => expect(network.detailRequests).toContain(linked.id));
    const button = await screen.findByRole("button", { name: "Launch" });
    await waitFor(() => expect(button).toHaveAttribute("aria-pressed", "true"));
    expect(network.listedProfiles).toContain(queueBetaProfileId);
    expect(screen.queryByText(/linked Queue is no longer available/)).not.toBeInTheDocument();
  });

  it("uses a Brand Profile carried in the deep link before resolving the queue", async () => {
    const network = useQueueWorkspace();
    const linked = routeQueues[1];

    await renderApplicationRoute(
      `/queues?queue_id=${linked.id}&brand_profile_id=${queueBetaProfileId}`,
    );

    const button = await screen.findByRole("button", { name: "Launch" });
    await waitFor(() => expect(button).toHaveAttribute("aria-pressed", "true"));
    expect(network.listedProfiles.at(-1)).toBe(queueBetaProfileId);
    expect(network.detailRequests).not.toContain(linked.id);
  });

  it("lists every Brand Profile's Queues until one is chosen", async () => {
    const network = useQueueWorkspace();

    await renderApplicationRoute("/queues");

    const alpha = await screen.findByRole("group", { name: "Alpha" });
    expect(within(alpha).getByRole("button", { name: "Weekly" })).toBeInTheDocument();
    const beta = screen.getByRole("group", { name: "Beta" });
    expect(within(beta).getByRole("button", { name: "Launch" })).toBeInTheDocument();
    expect(new Set(network.listedProfiles)).toEqual(
      new Set([queueAlphaProfileId, queueBetaProfileId]),
    );
    expect(screen.queryByText("Choose a Brand Profile")).not.toBeInTheDocument();
  });

  it("uses the only Brand Profile when a workspace has exactly one", async () => {
    const network = useQueueWorkspace(
      [routeBrandProfile(queueAlphaProfileId, "Alpha")],
      [routeQueues[0]],
    );

    await renderApplicationRoute("/queues");

    expect(await screen.findByRole("button", { name: "Weekly" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(network.listedProfiles).toContain(queueAlphaProfileId);
  });

  it("restores the selected Queue Brand Profile after a full reload", async () => {
    writeCookieConsent({ functional: true });
    const network = useQueueWorkspace();
    await renderApplicationRoute("/queues");

    await chooseWorkspaceProfile("Beta");
    expect(await screen.findByRole("button", { name: "Launch" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    cleanup();

    await renderApplicationRoute("/queues");

    expect(await screen.findByRole("button", { name: "Launch" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.queryByRole("button", { name: "Weekly" })).not.toBeInTheDocument();
    expect(network.listedProfiles.at(-1)).toBe(queueBetaProfileId);
  });

  it("carries the active Brand Profile into queue calendar links", async () => {
    useQueueWorkspace();
    const location = await renderApplicationRoute(
      `/queues?brand_profile_id=${queueAlphaProfileId}`,
    );

    fireEvent.click(await screen.findByRole("button", { name: "Weekly" }));

    await waitFor(() => {
      expect(location.router.state.location.searchStr).toContain(
        `brand_profile_id=${queueAlphaProfileId}`,
      );
      expect(location.router.state.location.searchStr).toContain(`queue_id=${routeQueues[0].id}`);
    });
  });

  it("lets an explicit workspace Brand Profile choice override a queue deep link", async () => {
    useQueueWorkspace();
    const linked = routeQueues[1];
    const location = await renderApplicationRoute(
      `/queues?queue_id=${linked.id}&brand_profile_id=${queueBetaProfileId}`,
    );
    expect(await screen.findByRole("button", { name: "Launch" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await chooseWorkspaceProfile("Alpha");

    await waitFor(() => {
      expect(location.router.state.location.searchStr).toContain(
        `brand_profile_id=${queueAlphaProfileId}`,
      );
      expect(location.router.state.location.searchStr).not.toContain("queue_id=");
    });
    expect(await screen.findByRole("button", { name: "Weekly" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("keeps month-to-week navigation inside app history and restores month on Back", async () => {
    useQueueWorkspace();
    const linked = routeQueues[0];
    const location = await renderApplicationRoute(
      `/queues?queue_id=${linked.id}&date=2028-02-29&period=month`,
    );

    fireEvent.click(
      await screen.findByRole("button", { name: "View posts on Tuesday, February 29, 2028" }),
    );
    await waitFor(() => expect(location.router.state.location.searchStr).toContain("period=week"));
    expect(location.router.state.location.pathname).toBe("/queues");

    act(() => location.router.history.back());
    await waitFor(() => expect(location.router.state.location.searchStr).toContain("period=month"));
    expect(location.router.state.location.pathname).toBe("/queues");
  });

  it("explains when a linked queue is unavailable instead of hiding the fallback", async () => {
    useQueueWorkspace();

    await renderApplicationRoute(
      `/queues?queue_id=323e4567-e89b-42d3-a456-426614174000&brand_profile_id=${queueAlphaProfileId}`,
    );

    expect(await screen.findByText(/linked Queue is no longer available/)).toBeInTheDocument();
    const fallback = screen.getByRole("button", { name: "Weekly" });
    expect(fallback).toHaveAttribute("aria-pressed", "true");
  });
});
