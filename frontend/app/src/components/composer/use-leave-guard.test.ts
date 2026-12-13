// @vitest-environment jsdom

import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterContextProvider,
} from "@tanstack/react-router";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { createElement, useState, type ReactNode } from "react";
import { useLeaveGuard } from "./use-leave-guard";

const routerSubscriptions: Array<() => void> = [];

afterEach(() => {
  cleanup();
  while (routerSubscriptions.length > 0) routerSubscriptions.pop()?.();
});

async function renderGuard(
  initialBlocked: boolean,
  saveDraft: (setBlocked: (blocked: boolean) => void) => Promise<boolean>,
) {
  const rootRoute = createRootRoute();
  const routeTree = rootRoute.addChildren([
    createRoute({
      component: () => null,
      getParentRoute: () => rootRoute,
      path: "/posts",
    }),
    createRoute({
      component: () => null,
      getParentRoute: () => rootRoute,
      path: "/queues",
    }),
  ]);
  const router = createRouter({
    history: createMemoryHistory({ initialEntries: ["/posts"] }),
    routeTree,
  });
  await act(() => router.load());
  routerSubscriptions.push(
    router.history.subscribe(({ action }) => {
      void router.load({ action });
    }),
  );
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(RouterContextProvider, { children, router });
  const { result } = renderHook(
    () => {
      const [blocked, setBlocked] = useState(initialBlocked);
      return useLeaveGuard({
        blocked,
        onNavigate: (view) => void router.navigate({ to: `/${view}` }),
        saveDraft: () => saveDraft(setBlocked),
      });
    },
    { wrapper },
  );
  return { result, router };
}

describe("composer leave guard", () => {
  it("navigates directly when nothing would be lost", async () => {
    const { result, router } = await renderGuard(false, () => Promise.resolve(true));
    await act(async () => result.current.requestNavigate("queues"));
    await waitFor(() => expect(router.state.location.pathname).toBe("/queues"));
    expect(result.current.isOpen).toBe(false);
  });

  it.each([
    [true, "/queues"],
    [false, "/posts"],
  ])("leaves only after a successful save (%s)", async (saves, expected) => {
    const { result, router } = await renderGuard(true, () => Promise.resolve(saves));
    await act(async () => result.current.requestNavigate("queues"));
    await waitFor(() => expect(result.current.isOpen).toBe(true));
    expect(router.state.location.pathname).toBe("/posts");
    await act(() => result.current.saveAndProceed());
    await waitFor(() => expect(router.state.location.pathname).toBe(expected));
    await waitFor(() => expect(result.current.isOpen).toBe(false));
  });

  it("proceeds when saving marks the composer clean before it resolves", async () => {
    const saved = Promise.withResolvers<boolean>();
    const { result, router } = await renderGuard(true, (setBlocked) => {
      setBlocked(false);
      return saved.promise;
    });
    await act(async () => result.current.requestNavigate("queues"));
    await waitFor(() => expect(result.current.isOpen).toBe(true));

    let savePromise: Promise<boolean> | undefined;
    await act(async () => {
      savePromise = result.current.saveAndProceed();
    });
    expect(result.current.isOpen).toBe(true);
    await act(async () => {
      saved.resolve(true);
      await savePromise;
    });

    await waitFor(() => expect(router.state.location.pathname).toBe("/queues"));
    expect(result.current.isOpen).toBe(false);
  });
});
