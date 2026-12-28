// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import type * as SidebarNavModule from "@/components/primitives/sidebar-nav";
import { I18nProvider } from "@/lib/i18n";
import { NavigationShell } from "./navigation-shell";

const workspace = vi.hoisted(() => ({
  value: {
    user: { id: "u1", email: "owner@example.test", name: "Owner" },
    brandProfiles: [
      { id: "profile-1", name: "Studio One" },
      { id: "profile-2", name: "Studio Two" },
    ],
    selectedBrandProfile: { id: "profile-1", name: "Studio One" },
    selectedBrandProfileId: "profile-1",
    workspaceName: "Medias Workspace",
    workspaces: [],
    selectedWorkspaceId: null,
    selectWorkspace: vi.fn(),
    isLoading: false,
    setSelectedBrandProfileId: vi.fn(),
    logout: vi.fn(),
    canReadLogs: true,
    canManageApiKeys: true,
    canReadAudit: true,
  },
}));

vi.mock("@/context/workspace.context", () => ({
  useWorkspace: () => workspace.value,
}));

vi.mock("@/lib/theme", () => ({
  useTheme: () => ({ requestedTheme: "light", setTheme: vi.fn() }),
}));

vi.mock("@/hooks/use-workspace-sign-out", () => ({
  useWorkspaceSignOut: () => vi.fn(),
}));

vi.mock("@/components/primitives/sidebar-nav", async (importOriginal) => ({
  ...(await importOriginal<typeof SidebarNavModule>()),
  SidebarNav: () => <nav aria-label="Workspace navigation" />,
}));

function setPlatform(platform: string): void {
  Object.defineProperty(window.navigator, "platform", { configurable: true, value: platform });
}

function renderShell() {
  const onNavigate = vi.fn();
  const view = render(
    <I18nProvider>
      <NavigationShell currentView="posts" onNavigate={onNavigate}>
        <button type="button">Workspace content</button>
      </NavigationShell>
    </I18nProvider>,
  );
  return {
    ...view,
    onNavigate,
    trigger: screen.getByRole("button", { name: "Search and jump to" }),
  };
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  setPlatform("Linux armv8l");
});

describe("breadcrumb loading", () => {
  it("leaves the announcement to the page and drops the placeholder when loaded", () => {
    workspace.value.isLoading = true;
    renderShell();
    const breadcrumb = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(breadcrumb.querySelector("[data-measured-skeleton]")).not.toBeNull();
    expect(breadcrumb).not.toHaveTextContent("Studio One");
    expect(breadcrumb.querySelector("[role='status']")).toBeNull();

    cleanup();
    workspace.value.isLoading = false;
    renderShell();
    const loaded = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(loaded.querySelector("[data-measured-skeleton]")).toBeNull();
    expect(loaded).toHaveTextContent("Studio One");
  });

  it("keeps one separator per crumb when there are no Brand Profiles", () => {
    const profiles = workspace.value.brandProfiles;
    workspace.value.brandProfiles = [];
    renderShell();
    const breadcrumb = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(breadcrumb.querySelectorAll(".lucide-chevron-right")).toHaveLength(1);
    workspace.value.brandProfiles = profiles;
  });
});

describe("workspace search shortcut", () => {
  it("opens from the pointer with focus on the search field and returns focus on Escape", async () => {
    const { trigger } = renderShell();
    fireEvent.click(trigger);

    const dialog = await screen.findByRole("dialog", { name: "Search and jump to" });
    const input = screen.getByRole("combobox", { name: "Search pages and Brand Profiles" });
    await waitFor(() => expect(input).toHaveFocus());

    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
  });

  it("opens from the keyboard, navigates to a destination, and closes without trapping focus", async () => {
    setPlatform("Win32");
    const { onNavigate } = renderShell();
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });

    const input = await screen.findByRole("combobox", {
      name: "Search pages and Brand Profiles",
    });
    await waitFor(() => expect(input).toHaveFocus());
    fireEvent.change(input, { target: { value: "Channels" } });
    fireEvent.click(screen.getByRole("option", { name: "Channels" }));

    expect(onNavigate).toHaveBeenCalledWith("channels", undefined);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("main")).toHaveFocus();

    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(await screen.findByRole("dialog", { name: "Search and jump to" })).toBeVisible();
    expect(screen.getByRole("combobox", { name: "Search pages and Brand Profiles" })).toHaveValue(
      "",
    );
  });

  it("moves the active option with arrows and opens it with Enter", async () => {
    const { onNavigate, trigger } = renderShell();
    fireEvent.click(trigger);

    const input = await screen.findByRole("combobox", {
      name: "Search pages and Brand Profiles",
    });
    const listbox = screen.getByRole("listbox", { name: "Pages and Brand Profiles" });
    expect(input).toHaveAttribute("aria-controls", listbox.id);
    expect(input).toHaveAttribute("aria-expanded", "true");

    const posts = screen.getByRole("option", { name: "Posts" });
    expect(posts).toHaveAttribute("aria-selected", "true");
    expect(input).toHaveAttribute("aria-activedescendant", posts.id);

    fireEvent.keyDown(input, { key: "ArrowDown" });
    const analytics = screen.getByRole("option", { name: "Analytics" });
    expect(analytics).toHaveAttribute("aria-selected", "true");
    expect(posts).toHaveAttribute("aria-selected", "false");
    expect(input).toHaveAttribute("aria-activedescendant", analytics.id);

    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(posts).toHaveAttribute("aria-selected", "true");
    expect(input).toHaveAttribute("aria-activedescendant", posts.id);

    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onNavigate).toHaveBeenCalledWith("analytics", undefined);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("ignores arrows and Enter while IME composition is active", async () => {
    const { onNavigate, trigger } = renderShell();
    fireEvent.click(trigger);

    const input = await screen.findByRole("combobox", {
      name: "Search pages and Brand Profiles",
    });
    const posts = screen.getByRole("option", { name: "Posts" });
    const arrow = new KeyboardEvent("keydown", {
      key: "ArrowDown",
      bubbles: true,
      cancelable: true,
    });
    Object.defineProperty(arrow, "isComposing", { value: true });
    fireEvent(input, arrow);

    expect(arrow.defaultPrevented).toBe(false);
    expect(posts).toHaveAttribute("aria-selected", "true");
    expect(input).toHaveAttribute("aria-activedescendant", posts.id);

    const enter = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    Object.defineProperty(enter, "isComposing", { value: true });
    fireEvent(input, enter);

    expect(enter.defaultPrevented).toBe(false);
    expect(onNavigate).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Search and jump to" })).toBeInTheDocument();
  });

  it.each(["Home", "End"])("leaves %s caret movement native", async (key) => {
    const { trigger } = renderShell();
    fireEvent.click(trigger);

    const input = await screen.findByRole("combobox", { name: "Search pages and Brand Profiles" });
    await waitFor(() =>
      expect(screen.getByRole("option", { name: "Posts" })).toHaveAttribute(
        "aria-selected",
        "true",
      ),
    );
    const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
    fireEvent(input, event);

    expect(event.defaultPrevented).toBe(false);
    expect(screen.getByRole("option", { name: "Posts" })).toHaveAttribute("aria-selected", "true");
  });

  it("keeps the empty-status announcement outside the listbox", async () => {
    const { trigger } = renderShell();
    fireEvent.click(trigger);

    const input = await screen.findByRole("combobox", {
      name: "Search pages and Brand Profiles",
    });
    fireEvent.change(input, { target: { value: "no such destination" } });

    const listbox = screen.getByRole("listbox", { name: "Pages and Brand Profiles" });
    const status = screen.getByText("No matching pages or Brand Profiles.");
    expect(status).toHaveAttribute("role", "status");
    expect(listbox.contains(status)).toBe(false);
  });

  it("opens the default first result with Enter before typing", async () => {
    const { onNavigate, trigger } = renderShell();
    fireEvent.click(trigger);

    const input = await screen.findByRole("combobox", {
      name: "Search pages and Brand Profiles",
    });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(onNavigate).toHaveBeenCalledWith("posts", undefined);
  });

  it("opens the first filtered result with Enter", async () => {
    const { onNavigate, trigger } = renderShell();
    fireEvent.click(trigger);

    const input = await screen.findByRole("combobox", {
      name: "Search pages and Brand Profiles",
    });
    fireEvent.change(input, { target: { value: "Channels" } });
    const channels = screen.getByRole("option", { name: "Channels" });
    expect(input).toHaveAttribute("aria-activedescendant", channels.id);

    fireEvent.keyDown(input, { key: "Enter" });
    expect(onNavigate).toHaveBeenCalledWith("channels", undefined);
  });

  it("restores the base document title when the shell unmounts", () => {
    const view = renderShell();
    expect(document.title).toBe("Posts — Medias");

    view.unmount();

    expect(document.title).toBe("Medias");
  });

  it("updates the document title and moves focus to the named main region on view changes", async () => {
    const view = renderShell();
    expect(document.title).toBe("Posts — Medias");
    expect(screen.getByRole("main", { name: "Posts" })).not.toHaveFocus();

    view.rerender(
      <I18nProvider>
        <NavigationShell currentView="analytics" onNavigate={vi.fn()}>
          <button type="button">Workspace content</button>
        </NavigationShell>
      </I18nProvider>,
    );

    await waitFor(() => expect(document.title).toBe("Analytics — Medias"));
    expect(screen.getByRole("main", { name: "Analytics" })).toHaveFocus();
  });

  it("includes Logs in quick jump when permitted and hides it without logs:read", async () => {
    const { onNavigate, trigger } = renderShell();
    fireEvent.click(trigger);
    const input = await screen.findByRole("combobox", {
      name: "Search pages and Brand Profiles",
    });
    fireEvent.change(input, { target: { value: "Logs" } });
    fireEvent.click(screen.getByRole("option", { name: "Logs" }));
    expect(onNavigate).toHaveBeenCalledWith("logs", undefined);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    cleanup();
    workspace.value.canReadLogs = false;
    renderShell();
    fireEvent.click(screen.getByRole("button", { name: "Search and jump to" }));
    const hiddenInput = await screen.findByRole("combobox", {
      name: "Search pages and Brand Profiles",
    });
    fireEvent.change(hiddenInput, { target: { value: "Logs" } });
    expect(screen.queryByRole("option", { name: "Logs" })).not.toBeInTheDocument();
    workspace.value.canReadLogs = true;
  });

  it("selects a Brand Profile, dismisses, and keeps the shortcut working", async () => {
    const { onNavigate, trigger } = renderShell();
    fireEvent.click(trigger);
    const input = await screen.findByRole("combobox", {
      name: "Search pages and Brand Profiles",
    });
    fireEvent.change(input, { target: { value: "Studio Two" } });
    fireEvent.click(screen.getByRole("option", { name: "Studio Two" }));

    expect(workspace.value.setSelectedBrandProfileId).toHaveBeenCalledWith("profile-2");
    expect(onNavigate).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    fireEvent.click(trigger);
    expect(await screen.findByRole("dialog", { name: "Search and jump to" })).toBeVisible();
  });
});
