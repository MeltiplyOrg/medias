// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TestMemoryRouter } from "@/test/router";
import { useLocation } from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { readCookieConsent, writeCookieConsent } from "@medias/ui/cookie-consent";

import { AppAuthProvider } from "@/components/auth/auth-provider";
import { I18nProvider } from "@/lib/i18n";
import WorkspaceSettings from "./workspace-settings";

const workspace = vi.hoisted(() => ({
  canManageSettings: false,
  isLoading: false,
}));

vi.mock("@/context/workspace.context", () => ({
  useWorkspace: () => ({
    user: { id: "u1", name: "Owner", email: "owner@example.test" },
    workspaceName: "Medias Workspace",
    canManageSettings: workspace.canManageSettings,
    isLoading: workspace.isLoading,
    sessionScope: { brandProfileId: null, isSignedIn: true, workspaceId: null },
    workspaces: [],
  }),
}));

vi.mock("@/lib/theme", () => ({
  useTheme: () => ({ requestedTheme: "light", setTheme: vi.fn() }),
}));

vi.mock("@/hooks/use-workspace-sign-out", () => ({
  useWorkspaceSignOut: () => vi.fn(),
}));

vi.mock("@/components/auth/account-security", () => ({
  AccountSecurity: () => <div>Security form</div>,
}));

vi.mock("@/app/(dashboard)/settings/page", () => ({
  default: () => <div>Administration</div>,
}));

vi.mock("@medias/ui/sidebar-glide-highlight", () => ({
  SidebarGlideHighlight: () => null,
}));

function LocationProbe() {
  const location = useLocation();
  return (
    <output data-testid="settings-location">{`${location.pathname}${location.searchStr}`}</output>
  );
}

function SettingsRouteFixture({
  initialEntry = "/settings?section=security",
}: {
  initialEntry?: string;
}) {
  return (
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <I18nProvider>
        <AppAuthProvider>
          <TestMemoryRouter initialEntries={[initialEntry]}>
            <WorkspaceSettings />
            <LocationProbe />
          </TestMemoryRouter>
        </AppAuthProvider>
      </I18nProvider>
    </QueryClientProvider>
  );
}

function renderSettings(initialEntry?: string) {
  return render(<SettingsRouteFixture initialEntry={initialEntry} />);
}

beforeEach(() => {
  document.cookie = "medias-consent=; Path=/; Max-Age=0";
  window.localStorage.clear();
  workspace.canManageSettings = false;
  workspace.isLoading = false;
});

afterEach(() => {
  cleanup();
  document.cookie = "medias-consent=; Path=/; Max-Age=0";
  window.localStorage.clear();
  vi.clearAllMocks();
});

function openPicker() {
  fireEvent.click(screen.getByRole("combobox", { name: "Settings sections" }));
}

describe("settings sections", () => {
  it("switches section from the compact picker and resets the content scroll", async () => {
    renderSettings();

    const heading = screen.getByRole("heading", { level: 1, name: "Account security" });
    const content = heading.parentElement?.parentElement;
    expect(content).not.toBeNull();
    content!.scrollTop = 120;

    openPicker();
    fireEvent.click(await screen.findByRole("option", { name: "Account" }));

    expect(
      await screen.findByRole("heading", { level: 1, name: "Account and workspace" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Settings sections" })).toHaveTextContent(
      "Account",
    );
    expect(content!.scrollTop).toBe(0);
  });

  it("offers the same sections in the compact picker as in the sidebar", async () => {
    workspace.canManageSettings = true;
    renderSettings();

    const sidebar = screen
      .getByRole("navigation", { name: "Settings sections" })
      .querySelectorAll("[data-sidebar-item]");
    const sidebarLabels = [...sidebar].map((item) => item.textContent);

    openPicker();
    const options = await screen.findAllByRole("option");

    expect(options.map((option) => option.textContent)).toEqual(sidebarLabels);
  });

  it.each(["bogus", ""])("normalizes section=%s to the rendered section", async (section) => {
    renderSettings(`/settings?section=${section}`);

    expect(screen.getByRole("heading", { level: 1, name: "Appearance" })).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByTestId("settings-location")).toHaveTextContent(
        "/settings?section=appearance",
      ),
    );
  });

  it("does not normalize an admin deep link before workspace roles resolve", async () => {
    workspace.isLoading = true;
    const view = renderSettings("/settings?section=administration");

    expect(screen.getByRole("heading", { level: 1, name: "Appearance" })).toBeInTheDocument();
    expect(screen.getByTestId("settings-location")).toHaveTextContent(
      "/settings?section=administration",
    );

    workspace.isLoading = false;
    workspace.canManageSettings = true;
    view.rerender(<SettingsRouteFixture initialEntry="/settings?section=administration" />);

    expect(screen.getByRole("heading", { level: 1, name: "Administration" })).toBeInTheDocument();
    expect(screen.getByTestId("settings-location")).toHaveTextContent(
      "/settings?section=administration",
    );
  });

  it("exposes current cookie consent and controls in Privacy", () => {
    renderSettings("/settings?section=privacy");

    expect(screen.getByRole("heading", { level: 1, name: "Privacy" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Cookie preferences" })).toBeInTheDocument();
    expect(screen.getByText("Not chosen yet")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Allow functional" }));
    expect(readCookieConsent()).toEqual({ functional: true });
    expect(screen.getByText("Allowed")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Reject optional" }));
    expect(readCookieConsent()).toEqual({ functional: false });
    expect(screen.getByText("Rejected")).toBeInTheDocument();
  });

  it("restores the stored cookie consent state when Privacy is reopened", () => {
    writeCookieConsent({ functional: false });
    renderSettings("/settings?section=privacy");

    expect(screen.getByText("Rejected")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Allow functional" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reject optional" })).not.toBeInTheDocument();
  });

  it("groups visible sections and hides admin-only groups from members", () => {
    const { rerender } = renderSettings();

    expect(screen.getByRole("group", { name: "General" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Account" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Workspace" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Publishing" })).toBeNull();

    workspace.canManageSettings = true;
    rerender(<SettingsRouteFixture />);

    expect(screen.getByRole("group", { name: "General" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Publishing" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Workspace" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Administration" })).toBeInTheDocument();
  });
});
