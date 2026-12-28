// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { writeCookieConsent } from "@medias/ui/cookie-consent";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
  useLocation,
  useNavigate,
} from "@tanstack/react-router";

import { renderTestRoutes } from "@/test/router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import DashboardLayout from "../../app/(dashboard)/layout";
import { I18nProvider, loadLanguage } from "@/lib/i18n";
import RouteErrorFallback from "@/components/layout/route-error";
import * as frontendTelemetry from "@/lib/frontend-telemetry";
import { SIDEBAR_SECTIONS, workspaceNavItems } from "@/lib/navigation";

const mocks = vi.hoisted(() => ({
  reportFrontendError: vi.fn(),
  shouldThrow: true,
  setTheme: vi.fn(),
  workspace: {
    user: { id: "u1", email: "owner@example.test", name: "Owner" },
    brandProfiles: [] as { id: string; name: string }[],
    integrations: [] as {
      id: string;
      brand_profile_id: string;
      platform: string;
      platform_user_id: string;
      display_name: string;
      connection_status: string;
    }[],
    selectedBrandProfile: null as null | { id: string; name: string },
    selectedBrandProfileId: null,
    workspaceName: null as string | null,
    isLoading: false,
    workspaces: [],
    selectedWorkspaceId: null,
    selectWorkspace: vi.fn(),
    setSelectedBrandProfileId: vi.fn(),
    logout: vi.fn(),
    canReadLogs: true,
    canManageApiKeys: true,
    canReadAudit: true,
  },
}));

vi.mock("@/app/providers", () => ({
  AppProviders: ({ children }: { children: React.ReactNode }) => children,
}));

vi.mock("@/context/workspace.context", () => ({
  WorkspaceProvider: ({ children }: { children: React.ReactNode }) => children,
  useWorkspace: () => mocks.workspace,
}));

vi.mock("@/context/publishing-timezone.context", () => ({
  PublishingTimeZoneProvider: ({ children }: { children: React.ReactNode }) => children,
  usePublishingTimeZone: () => "UTC",
}));

vi.mock("@/lib/theme", () => ({
  useTheme: () => ({ requestedTheme: "light", setTheme: mocks.setTheme }),
}));

vi.mock("@/hooks/use-workspace-sign-out", () => ({
  useWorkspaceSignOut: () => vi.fn(),
}));

vi.mock("@/hooks/use-session-scope", () => ({
  useSessionScope: () => ({
    brandProfileId: null,
    isSignedIn: true,
    workspaceId: null,
  }),
}));

vi.mock("@/lib/queries", () => ({
  useOnboarding: () => ({
    data: { status: "not_applicable" },
    isPending: false,
  }),
}));

function LocationProbe(): React.ReactElement {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <div>
      <output data-testid="location">{`${location.pathname}${location.searchStr}`}</output>
      <button type="button" onClick={() => void navigate({ href: "/posts?view=calendar" })}>
        Show Posts calendar
      </button>
      <button type="button" onClick={() => void navigate({ href: "/settings?section=security" })}>
        Show security
      </button>
      <button type="button" onClick={() => void navigate({ href: "/analytics-archive" })}>
        Show unknown page
      </button>
    </div>
  );
}

function WorkspaceProbe(): React.ReactElement {
  return (
    <I18nProvider>
      <DashboardLayout>
        <LocationProbe />
      </DashboardLayout>
    </I18nProvider>
  );
}

async function renderWorkspace(entry = "/posts") {
  const workspacePaths = [
    "/posts",
    "/analytics",
    "/logs",
    "/channels",
    "/queues",
    "/settings",
    "$",
  ];
  return renderTestRoutes(
    workspacePaths.map((path) => ({ path, component: WorkspaceProbe })),
    [entry],
  );
}

class TestResizeObserver implements ResizeObserver {
  constructor(_callback: ResizeObserverCallback) {}
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", TestResizeObserver);
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
});

beforeEach(() => {
  mocks.shouldThrow = true;
  mocks.workspace.workspaceName = null;
  mocks.workspace.selectedBrandProfile = null;
  mocks.workspace.brandProfiles = [];
  mocks.workspace.integrations = [];
  mocks.workspace.canReadLogs = true;
  mocks.workspace.canReadAudit = true;
  mocks.setTheme.mockReset();
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  window.localStorage.clear();
  document.cookie = "medias-consent=; Path=/; Max-Age=0";
  document.documentElement.lang = "en";
});

describe("workspace navigation selection", () => {
  it("follows pathname changes and stays truthful on query-only navigation", async () => {
    await renderWorkspace();
    const location = screen.getByTestId("location");
    const posts = screen.getByRole("link", { name: "Posts" });
    expect(posts).toHaveAttribute("aria-current", "page");

    fireEvent.click(screen.getByRole("link", { name: "Analytics" }));
    await waitFor(() => expect(location).toHaveTextContent("/analytics"));
    expect(screen.getByRole("link", { name: "Analytics" })).toHaveAttribute("aria-current", "page");
    expect(posts).not.toHaveAttribute("aria-current");

    fireEvent.click(screen.getByRole("button", { name: "Show Posts calendar" }));
    await waitFor(() => expect(location).toHaveTextContent("/posts?view=calendar"));
    expect(screen.getByRole("link", { name: "Posts" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Analytics" })).not.toHaveAttribute("aria-current");

    const accountMenu = screen.getByRole("button", { name: "Account menu" });
    fireEvent.pointerDown(accountMenu, { button: 0 });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Account settings" }));
    await waitFor(() => expect(location).toHaveTextContent("/settings?section=account"));
    expect(screen.getByRole("link", { name: "Settings" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("navigation", { name: "Breadcrumb" })).toHaveTextContent("Settings");

    fireEvent.click(screen.getByRole("button", { name: "Show security" }));
    await waitFor(() => expect(location).toHaveTextContent("/settings?section=security"));
    expect(screen.getByRole("link", { name: "Settings" })).toHaveAttribute("aria-current", "page");

    fireEvent.click(screen.getByRole("button", { name: "Show unknown page" }));
    await waitFor(() => expect(location).toHaveTextContent("/analytics-archive"));
    expect(screen.getByRole("link", { name: "Posts" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Analytics" })).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("navigation", { name: "Breadcrumb" })).toHaveTextContent("Posts");
  });

  it("shows the search shortcut on the sidebar search row", async () => {
    await renderWorkspace();
    const rail = screen.getByRole("complementary", { name: "Workspace navigation" });
    const search = within(rail).getByRole("button", { name: "Search and jump to" });
    expect(search.textContent).toMatch(/(Ctrl |⌘)K/);
  });

  it("shares destinations and theme preferences with the mobile drawer", async () => {
    await renderWorkspace();
    const opener = screen.getByRole("button", { name: "Open navigation menu" });
    opener.focus();
    fireEvent.click(opener);

    const drawer = await screen.findByRole("dialog", {
      name: "Workspace navigation",
    });
    expect(within(drawer).getByRole("link", { name: "Queues" })).toBeVisible();
    expect(within(drawer).getByRole("link", { name: "Logs" })).toHaveAttribute("href", "/logs");
    expect(within(drawer).getByRole("link", { name: "Settings" })).toBeVisible();

    fireEvent.click(within(drawer).getByRole("link", { name: "Channels" }));
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/channels"));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("link", { name: "Channels" })).toHaveAttribute("aria-current", "page");

    fireEvent.click(opener);
    const reopened = await screen.findByRole("dialog", {
      name: "Workspace navigation",
    });
    expect(within(reopened).getByRole("link", { name: "Channels" })).toHaveAttribute(
      "aria-current",
      "page",
    );

    const account = within(reopened).getByRole("button", { name: "Account menu" });
    fireEvent.pointerDown(account, { button: 0 });
    const menu = await screen.findByRole("menu", { name: "Account menu" });
    expect(within(menu).getByRole("menuitemradio", { name: "Light" })).toBeInTheDocument();
    expect(within(menu).getByRole("menuitemradio", { name: "Dark" })).toBeInTheDocument();
    expect(within(menu).getByRole("menuitemradio", { name: "System" })).toBeInTheDocument();

    fireEvent.click(within(menu).getByRole("menuitemradio", { name: "Dark" }));
    expect(mocks.setTheme).toHaveBeenCalledWith("dark");

    fireEvent.keyDown(menu, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("main", { name: "Channels" })).toHaveFocus();
  });

  it.each([
    ["undecided", null],
    ["rejected", false],
  ] as const)("shows the theme consent requirement while consent is %s", async (_state, choice) => {
    if (choice !== null) writeCookieConsent({ functional: choice });
    await renderWorkspace();

    fireEvent.pointerDown(screen.getByRole("button", { name: "Account menu" }), { button: 0 });
    const menu = await screen.findByRole("menu", { name: "Account menu" });

    expect(
      within(menu).getByText(
        "Saving your preference across visits requires functional cookie consent.",
      ),
    ).toBeInTheDocument();
  });

  it("hides the theme consent requirement after functional consent", async () => {
    writeCookieConsent({ functional: true });
    await renderWorkspace();

    fireEvent.pointerDown(screen.getByRole("button", { name: "Account menu" }), { button: 0 });
    const menu = await screen.findByRole("menu", { name: "Account menu" });

    expect(
      within(menu).queryByText(
        "Saving your preference across visits requires functional cookie consent.",
      ),
    ).not.toBeInTheDocument();
  });

  it("renders primary destinations as links without losing SPA navigation", async () => {
    await renderWorkspace();
    const location = screen.getByTestId("location");
    const analytics = screen.getByRole("link", { name: "Analytics" });

    expect(analytics).toHaveAttribute("href", "/analytics");
    expect(screen.getByRole("link", { name: "Logs" })).toHaveAttribute("href", "/logs");
    expect(screen.getByRole("link", { name: "Settings" })).toHaveAttribute("href", "/settings");

    fireEvent.click(analytics, { button: 1 });
    expect(location).toHaveTextContent("/posts");
    fireEvent.click(analytics, { ctrlKey: true });
    expect(location).toHaveTextContent("/posts");

    fireEvent.click(analytics);
    await waitFor(() => expect(location).toHaveTextContent("/analytics"));
    expect(screen.getByRole("link", { name: "Analytics" })).toHaveAttribute("aria-current", "page");
  });

  it("navigates to Logs, jumps there from search, and hides Logs without logs:read", async () => {
    const { router } = await renderWorkspace();
    fireEvent.click(screen.getByRole("link", { name: "Logs" }));
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/logs"));
    expect(screen.getByRole("link", { name: "Logs" })).toHaveAttribute("aria-current", "page");
    await waitFor(() => expect(document.title).toBe("Logs — Medias"));
    expect(screen.getByRole("main", { name: "Logs" })).toHaveFocus();
    void router;

    fireEvent.click(
      within(screen.getByRole("banner")).getByRole("button", { name: "Search and jump to" }),
    );
    const input = await screen.findByRole("combobox", {
      name: "Search pages and Brand Profiles",
    });
    fireEvent.change(input, { target: { value: "Logs" } });
    fireEvent.click(screen.getByRole("option", { name: "Logs" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    cleanup();
    mocks.workspace.canReadLogs = false;
    await renderWorkspace();
    expect(screen.queryByRole("link", { name: "Logs" })).not.toBeInTheDocument();
    fireEvent.click(
      within(screen.getByRole("banner")).getByRole("button", { name: "Search and jump to" }),
    );
    const hiddenInput = await screen.findByRole("combobox", {
      name: "Search pages and Brand Profiles",
    });
    fireEvent.change(hiddenInput, { target: { value: "Logs" } });
    expect(screen.queryByRole("option", { name: "Logs" })).not.toBeInTheDocument();
  });

  it("restores the document title through browser back and forward navigation", async () => {
    const { router } = await renderWorkspace();

    fireEvent.click(screen.getByRole("link", { name: "Analytics" }));
    await waitFor(() => expect(document.title).toBe("Analytics — Medias"));

    act(() => router.history.back());
    await waitFor(() => expect(document.title).toBe("Posts — Medias"));
    expect(screen.getByRole("main", { name: "Posts" })).toHaveFocus();

    act(() => router.history.forward());
    await waitFor(() => expect(document.title).toBe("Analytics — Medias"));
    expect(screen.getByRole("main", { name: "Analytics" })).toHaveFocus();
  });

  it("names every navigation landmark", async () => {
    await renderWorkspace();

    const navigationLandmarks = screen.getAllByRole("navigation");
    expect(navigationLandmarks.length).toBeGreaterThanOrEqual(2);
    for (const landmark of navigationLandmarks) {
      expect(landmark).toHaveAccessibleName(/.+/);
    }
  });

  it("offers docs, issue reporting and email support from the top bar", async () => {
    await renderWorkspace();

    fireEvent.pointerDown(screen.getByRole("button", { name: "Help and resources" }), {
      button: 0,
    });
    const menu = await screen.findByRole("menu", { name: "Help and resources" });

    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((item) => item.getAttribute("href")),
    ).toEqual([
      "https://meltiply.com/medias/docs",
      "https://github.com/MeltiplyOrg/medias/issues/new",
      "mailto:support@medias.meltiply.com",
    ]);
  });

  it("keeps every sidebar control mounted when the rail collapses", async () => {
    mocks.workspace.brandProfiles = [{ id: "profile-a", name: "Alpha Brand" }];
    await renderWorkspace();
    const sidebar = screen.getByRole("complementary", { name: "Workspace navigation" });
    const controls = () => [...sidebar.querySelectorAll("a, button, svg")];
    const toggle = screen.getByRole("button", { name: "Collapse sidebar" });
    expect(toggle.parentElement).toHaveTextContent("Medias");
    const before = controls().filter((element) => !toggle.contains(element));

    fireEvent.click(toggle);

    const after = controls().filter((element) => !toggle.contains(element));
    expect(after).toHaveLength(before.length);
    for (const [index, element] of after.entries()) expect(element).toBe(before[index]);
  });

  it("places every primary destination in a sidebar section", () => {
    expect(SIDEBAR_SECTIONS.flatMap((section) => section.views).toSorted()).toEqual(
      workspaceNavItems("primary")
        .map((item) => item.id)
        .toSorted(),
    );
  });

  it("filters by Brand Profile from the sidebar folder", async () => {
    mocks.workspace.brandProfiles = [{ id: "profile-a", name: "Alpha Brand" }];
    await renderWorkspace();
    const sidebar = within(screen.getByRole("complementary", { name: "Workspace navigation" }));

    fireEvent.click(sidebar.getByRole("button", { name: "Alpha Brand" }));

    expect(mocks.workspace.setSelectedBrandProfileId).toHaveBeenCalledWith("profile-a");
  });

  it("folds Brand Profile folders in the rail and remembers which were open", async () => {
    writeCookieConsent({ functional: true });
    mocks.workspace.brandProfiles = [
      { id: "profile-a", name: "Alpha Brand" },
      { id: "profile-b", name: "Beta Brand" },
    ];
    mocks.workspace.integrations = ["profile-a", "profile-b"].map((profile) => ({
      id: `channel-${profile}`,
      brand_profile_id: profile,
      platform: "youtube",
      platform_user_id: profile,
      display_name: `Videos of ${profile}`,
      connection_status: "connected",
    }));
    await renderWorkspace();
    const sidebar = () =>
      within(screen.getByRole("complementary", { name: "Workspace navigation" }));
    expect(sidebar().queryByText(/Videos of/)).toBeNull();
    fireEvent.click(sidebar().getByRole("button", { name: "Show channels of Alpha Brand" }));

    fireEvent.click(sidebar().getByRole("button", { name: "Collapse sidebar" }));
    await waitFor(() => expect(sidebar().queryByText(/Videos of/)).toBeNull());

    fireEvent.click(sidebar().getByRole("button", { name: "Expand sidebar" }));
    expect(await sidebar().findByText("Videos of profile-a")).toBeInTheDocument();
    expect(sidebar().queryByText("Videos of profile-b")).toBeNull();

    cleanup();
    await renderWorkspace();
    expect(sidebar().getByText("Videos of profile-a")).toBeInTheDocument();
    expect(sidebar().queryByText("Videos of profile-b")).toBeNull();
  });

  it("lists each Brand Profile's own channels inside its folder", async () => {
    mocks.workspace.brandProfiles = [{ id: "profile-a", name: "Alpha Brand" }];
    mocks.workspace.integrations = [
      {
        id: "channel-a",
        brand_profile_id: "profile-a",
        platform: "youtube",
        platform_user_id: "uc-a",
        display_name: "Alpha Videos",
        connection_status: "connected",
      },
      {
        id: "channel-b",
        brand_profile_id: "profile-b",
        platform: "tiktok",
        platform_user_id: "tt-b",
        display_name: "Other Clips",
        connection_status: "connected",
      },
    ];
    await renderWorkspace();
    const sidebar = within(screen.getByRole("complementary", { name: "Workspace navigation" }));

    expect(sidebar.queryByText("Alpha Videos")).toBeNull();
    const toggle = sidebar.getByRole("button", { name: "Show channels of Alpha Brand" });
    fireEvent.click(toggle);

    expect(await sidebar.findByRole("button", { name: "Alpha Videos · YouTube" })).toBeVisible();
    expect(sidebar.queryByText("Other Clips")).toBeNull();

    fireEvent.click(toggle);
    await waitFor(() => expect(sidebar.queryByText("Alpha Videos")).toBeNull());
  });

  it("persists the collapsed rail only through functional storage consent", async () => {
    writeCookieConsent({ functional: true });
    await renderWorkspace();

    fireEvent.click(screen.getByRole("button", { name: "Collapse sidebar" }));
    expect(window.localStorage.getItem("medias.sidebar-collapsed")).toBe("true");
    expect(screen.getByRole("button", { name: "Expand sidebar" })).toBeInTheDocument();

    cleanup();
    await renderWorkspace();
    expect(screen.getByRole("button", { name: "Expand sidebar" })).toBeInTheDocument();

    writeCookieConsent({ functional: false });
    expect(window.localStorage.getItem("medias.sidebar-collapsed")).toBeNull();

    cleanup();
    await renderWorkspace();
    fireEvent.click(screen.getByRole("button", { name: "Collapse sidebar" }));
    expect(screen.getByRole("button", { name: "Expand sidebar" })).toBeInTheDocument();
    expect(window.localStorage.getItem("medias.sidebar-collapsed")).toBeNull();
  });

  it("stores an in-session collapse choice when functional consent is granted later", async () => {
    await renderWorkspace();

    fireEvent.click(screen.getByRole("button", { name: "Collapse sidebar" }));
    expect(window.localStorage.getItem("medias.sidebar-collapsed")).toBeNull();

    writeCookieConsent({ functional: true });
    expect(window.localStorage.getItem("medias.sidebar-collapsed")).toBe("true");

    cleanup();
    await renderWorkspace();
    expect(screen.getByRole("button", { name: "Expand sidebar" })).toBeInTheDocument();
  });

  it("exposes full truncated workspace and Brand Profile names to focus and touch", async () => {
    const workspaceName = "A very long workspace name that cannot fit in the rail";
    const profileName = "A very long Brand Profile name that cannot fit in the breadcrumb";
    mocks.workspace.workspaceName = workspaceName;
    mocks.workspace.brandProfiles = [{ id: "profile-long", name: profileName }];
    mocks.workspace.selectedBrandProfile = { id: "profile-long", name: profileName };
    await renderWorkspace();

    const breadcrumb = within(screen.getByRole("navigation", { name: "Breadcrumb" }));
    const workspaceTrigger = breadcrumb.getByRole("button", { name: workspaceName });
    expect(workspaceTrigger).toHaveAccessibleDescription(workspaceName);

    fireEvent.keyDown(document, { key: "Tab" });
    workspaceTrigger.focus();
    expect(await screen.findByRole("tooltip")).toHaveTextContent(workspaceName);
    fireEvent.focusOut(workspaceTrigger);

    fireEvent.click(breadcrumb.getByRole("button", { name: new RegExp(profileName) }));
    expect(await screen.findByRole("menuitemradio", { name: profileName })).toBeChecked();
  });

  it("lets long Brand Profile results wrap in the command palette", async () => {
    const profileName = "A very long unicode Brand Profile name with no convenient breakpoints";
    mocks.workspace.brandProfiles = [{ id: "profile-long", name: profileName }];
    await renderWorkspace();

    fireEvent.click(
      within(screen.getByRole("banner")).getByRole("button", { name: "Search and jump to" }),
    );
    const input = await screen.findByRole("combobox", { name: "Search pages and Brand Profiles" });
    fireEvent.change(input, { target: { value: profileName } });

    const option = screen.getByRole("option", { name: profileName });
    const text = within(option).getByText(profileName).closest(".wrap-anywhere");
    expect(option).not.toHaveClass("whitespace-nowrap");
    expect(text).not.toBeNull();
    expect(text).not.toHaveClass("truncate");
  });

  it("localizes the fallback workspace name and navigation labels", async () => {
    writeCookieConsent({ functional: true });
    window.localStorage.setItem("medias.language", "de");
    await loadLanguage("de");

    await renderWorkspace();

    expect(screen.getByRole("navigation", { name: "Navigation" })).toHaveTextContent(
      "Arbeitsbereich",
    );
    expect(screen.getByRole("button", { name: "Kontomenü" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Einstellungen" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Hilfe und Ressourcen" })).toBeVisible();
  });
});

describe("route error boundaries", () => {
  it("keeps workspace navigation chrome around a child route error and recovers in place", async () => {
    const report = vi.spyOn(frontendTelemetry, "reportFrontendError");

    function WorkspaceErrorProbe(): React.ReactElement {
      return (
        <I18nProvider>
          <DashboardLayout>
            <Outlet />
          </DashboardLayout>
        </I18nProvider>
      );
    }
    function PostsProbe(): React.ReactElement {
      if (mocks.shouldThrow) throw new Error("Posts route failed");
      return <div>Posts route recovered</div>;
    }

    const rootRoute = createRootRoute();
    const shellRoute = createRoute({
      component: WorkspaceErrorProbe,
      getParentRoute: () => rootRoute,
      id: "workspace",
    });
    const postsRoute = createRoute({
      component: PostsProbe,
      errorComponent: RouteErrorFallback,
      getParentRoute: () => shellRoute,
      path: "/posts",
    });
    const router = createRouter({
      history: createMemoryHistory({ initialEntries: ["/posts"] }),
      routeTree: rootRoute.addChildren([shellRoute.addChildren([postsRoute])]),
    });
    await act(() => router.load());
    render(<RouterProvider router={router} />);

    expect(await screen.findByRole("alert", { name: "An error has occurred." })).toHaveTextContent(
      "An error has occurred.",
    );
    expect(screen.getByLabelText("Workspace navigation")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Analytics" })).toBeInTheDocument();
    expect(report).toHaveBeenCalledWith(expect.any(Error), "route-error");

    mocks.shouldThrow = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() => expect(screen.getByText("Posts route recovered")).toBeInTheDocument());
    expect(screen.getByLabelText("Workspace navigation")).toBeInTheDocument();
    expect(screen.queryByRole("alert", { name: "An error has occurred." })).not.toBeInTheDocument();
  });
});
