// @vitest-environment jsdom
import { useEffect, useState } from "react";
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useLocation } from "@tanstack/react-router";
import { announcedText } from "@/test/accessible-text";
import { TestMemoryRouter } from "@/test/router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type * as I18nModule from "@/lib/i18n";
import type { BrandProfile, PlatformAccount } from "@/types";

type PlatformCapability = PlatformAccount["capabilities"];

const listeners = vi.hoisted(() => new Set<() => void>());
function notifyWorkspace() {
  listeners.forEach((l) => l());
}

const workspace = vi.hoisted(() => ({
  brandProfiles: [] as BrandProfile[],
  integrations: [],
  isAdmin: true,
  selectedBrandProfile: null as BrandProfile | null,
  selectedBrandProfileId: null as string | null,
  setSelectedBrandProfileId: vi.fn((id: string | null) => {
    workspace.selectedBrandProfileId = id;
    workspace.selectedBrandProfile = workspace.brandProfiles.find((p) => p.id === id) ?? null;
    notifyWorkspace();
  }),
  selectedPlatforms: [] as string[],
  setSelectedPlatforms: vi.fn((update: string[] | ((prev: string[]) => string[])) => {
    workspace.selectedPlatforms =
      typeof update === "function" ? update(workspace.selectedPlatforms) : update;
    notifyWorkspace();
  }),
  user: { name: "Alpha Admin" },
  workspaceName: "Alpha Workspace",
}));

const queryMutations = vi.hoisted(() => ({
  create: { error: null, mutate: vi.fn() },
  delete: { error: null as Error | null, mutate: vi.fn() },
  disconnect: { isPending: false, mutateAsync: vi.fn<(id: string) => Promise<void>>() },
  oauth: { mutateAsync: vi.fn() },
  update: { error: null, mutate: vi.fn() },
}));

const queryResults = vi.hoisted(() => ({
  capabilities: { data: [] as PlatformCapability[], error: null },
  platforms: {
    data: [] as PlatformAccount[],
    error: null,
    isLoading: false,
    refetch: async () => ({ data: [], error: null }),
  },
}));

const toastMock = vi.hoisted(() => vi.fn());

const navigation = vi.hoisted(() => ({
  pathname: "/channels",
  searchParams: new URLSearchParams(),
}));

vi.mock("@/context/workspace.context", () => ({
  useWorkspace: () => {
    const [, setTick] = useState(0);
    useEffect(() => {
      const listener = () => setTick((t) => t + 1);
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    }, []);
    return {
      ...workspace,
      canManageConfiguration: true,
      canManageSettings: true,
      canWriteContent: true,
      isInstallationOwner: false,
      logout: vi.fn(),
    };
  },
}));
vi.mock("@/hooks/use-session-scope", () => ({
  useSessionScope: () => ({ isSignedIn: true, workspaceId: "workspace-1" }),
}));
vi.mock("@/lib/i18n", async (importOriginal) => {
  const actual = await importOriginal<typeof I18nModule>();
  return {
    ...actual,
    useI18n: () => ({
      language: "en" as const,
      t: (value: string, values?: Record<string, string | number>) =>
        actual.translate("en", value, values),
      tStatus: (value: string) => value,
    }),
  };
});
vi.mock("@/lib/navigation", () => ({
  usePathname: () => navigation.pathname,
  useSearchParams: () => navigation.searchParams,
}));
vi.mock("@/lib/theme", () => ({
  useTheme: () => ({
    requestedTheme: "light",
    setTheme: vi.fn(),
    theme: "light",
    toggleTheme: vi.fn(),
  }),
}));
vi.mock("@/lib/queries", () => ({
  useCreateBrandProfile: () => queryMutations.create,
  useDeleteBrandProfile: () => queryMutations.delete,
  useDisconnectPlatform: () => queryMutations.disconnect,
  usePlatformCapabilities: () => queryResults.capabilities,
  usePlatforms: () => queryResults.platforms,
  useStartPlatformOAuth: () => queryMutations.oauth,
  useUpdateBrandProfile: () => queryMutations.update,
}));
vi.mock("@medias/ui/toast", () => ({
  toast: toastMock,
}));
import { ApiError } from "@/lib/api";
import { ChannelsView } from "./channels-view";

const alphaProfile: BrandProfile = {
  color: "#b91c1c",
  created_at: "2026-01-01T00:00:00.000Z",
  deleted_at: null,
  description: "Editorial tools for independent publishers.",
  id: "00000000-0000-4000-8000-000000000001",
  name: "Alpha Brand",
  org_id: "00000000-0000-4000-8000-000000000010",
  purge_at: null,
  updated_at: "2026-01-01T00:00:00.000Z",
};

const betaProfile: BrandProfile = {
  ...alphaProfile,
  id: "00000000-0000-4000-8000-000000000003",
  name: "Beta Brand",
};

const connectedAccount: PlatformAccount = {
  avatar_url: null,
  username: null,
  brand_profile_id: alphaProfile.id,
  capabilities: {
    accepted_mime_types: [],
    analytics: false,
    asset_types: [],
    comments: false,
    connect_available: false,
    max_caption_length: null,
    max_file_size: null,
    max_hashtags: null,
    max_media_count: null,
    max_video_duration_sec: null,
    min_media_count: 0,
    multi_asset_types: [],
    notes: [],
    platform: "tiktok",
    publish: false,
    reply: false,
  },
  connection_status: "connected",
  created_at: "2026-01-01T00:00:00.000Z",
  display_name: "Alpha TikTok",
  id: "00000000-0000-4000-8000-000000000011",
  last_synced_at: null,
  org_id: alphaProfile.org_id,
  platform: "tiktok",
  platform_user_id: "alpha-tiktok",
  rate_limit_budget: null,
  scopes: [],
  token_expires_at: null,
  updated_at: "2026-01-01T00:00:00.000Z",
};

const youtubeAccount: PlatformAccount = {
  ...connectedAccount,
  connection_status: "expired",
  display_name: "Alpha YouTube",
  id: "00000000-0000-4000-8000-000000000012",
  platform: "youtube",
  platform_user_id: "alpha-youtube",
};

const betaAccount: PlatformAccount = {
  ...connectedAccount,
  brand_profile_id: betaProfile.id,
  connection_status: "reconnect_required",
  display_name: "Beta Instagram",
  id: "00000000-0000-4000-8000-000000000013",
  platform: "instagram",
  platform_user_id: "beta-instagram",
};

function resetScope() {
  workspace.brandProfiles = [alphaProfile, betaProfile];
  workspace.integrations = [];
  workspace.isAdmin = true;
  workspace.selectedBrandProfile = null;
  workspace.selectedBrandProfileId = null;
  workspace.selectedPlatforms = [];
  workspace.setSelectedBrandProfileId.mockClear();
  workspace.setSelectedPlatforms.mockClear();
  queryMutations.disconnect.mutateAsync.mockReset();
  queryMutations.disconnect.isPending = false;
  queryMutations.oauth.mutateAsync.mockReset();
  queryResults.platforms.data = [];
  navigation.searchParams = new URLSearchParams();
  toastMock.mockClear();
}

function channelsElement() {
  return (
    <TestMemoryRouter>
      <ChannelsView />
      <LocationProbe />
    </TestMemoryRouter>
  );
}

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{`${location.pathname}${location.searchStr}`}</div>;
}

function renderChannels() {
  return render(channelsElement());
}

function bulkActionButton() {
  return screen.getByRole("button", { name: "Disconnect" });
}

function selectionDock() {
  const region = screen.queryByRole("region", { name: "Selection actions" });
  return region ? within(region).queryByRole("status") : null;
}

async function expectSelection(text: string) {
  await waitFor(() => expect(announcedText(selectionDock())).toBe(text));
}

beforeAll(() => {
  Element.prototype.scrollIntoView = () => undefined;
});

afterEach(() => {
  cleanup();
});
beforeEach(() => {
  resetScope();
});

describe("Channels OAuth outcome", () => {
  it("announces a connected Channel as a one-shot toast and keeps unrelated params", async () => {
    navigation.searchParams = new URLSearchParams("oauth=connected&provider=facebook&review=keep");
    renderChannels();

    await waitFor(() =>
      expect(toastMock).toHaveBeenCalledWith("Facebook connected successfully.", {
        description: "The Channel is ready to publish and schedule.",
        variant: "success",
      }),
    );
    expect(toastMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Facebook connected successfully.")).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByTestId("location")).toHaveTextContent("/channels?review=keep"),
    );
  });

  it("drops the add request from the URL when the dialog closes", async () => {
    navigation.searchParams = new URLSearchParams("tab=add&review=keep");
    renderChannels();

    fireEvent.keyDown(await screen.findByRole("dialog"), { key: "Escape" });

    await waitFor(() =>
      expect(screen.getByTestId("location")).toHaveTextContent("/channels?review=keep"),
    );
  });

  it("shows an OAuth error once and clears it from the URL", async () => {
    navigation.searchParams = new URLSearchParams(
      "oauth=provider_error&provider=youtube&review=keep",
    );
    const first = renderChannels();

    expect(
      await screen.findByText(
        "YouTube connection could not be completed because the provider rejected the exchange.",
      ),
    ).toBeVisible();
    await waitFor(() =>
      expect(screen.getByTestId("location")).toHaveTextContent("/channels?review=keep"),
    );

    navigation.searchParams = new URLSearchParams("review=keep");
    first.rerender(channelsElement());
    expect(
      screen.getByText(
        "YouTube connection could not be completed because the provider rejected the exchange.",
      ),
    ).toBeVisible();

    first.unmount();
    renderChannels();
    expect(
      screen.queryByText(
        "YouTube connection could not be completed because the provider rejected the exchange.",
      ),
    ).not.toBeInTheDocument();
  });

  it("clears a retained error when a later connection succeeds", async () => {
    navigation.searchParams = new URLSearchParams("oauth=provider_error&provider=youtube");
    const first = renderChannels();
    expect(
      await screen.findByText(
        "YouTube connection could not be completed because the provider rejected the exchange.",
      ),
    ).toBeVisible();
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/channels"));

    navigation.searchParams = new URLSearchParams("oauth=connected&provider=facebook");
    first.rerender(channelsElement());

    await waitFor(() =>
      expect(toastMock).toHaveBeenCalledWith("Facebook connected successfully.", {
        description: "The Channel is ready to publish and schedule.",
        variant: "success",
      }),
    );
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/channels"));
    expect(
      screen.queryByText(
        "YouTube connection could not be completed because the provider rejected the exchange.",
      ),
    ).not.toBeInTheDocument();
  });

  it.each([
    ["an unknown provider", "oauth=consent_denied&provider=not-a-real-provider"],
    ["a missing provider", "oauth=consent_denied"],
  ])("bounds the provider name for %s", (_example, search) => {
    navigation.searchParams = new URLSearchParams(search);
    renderChannels();

    expect(
      screen.getByText("The provider connection was cancelled before permission was granted."),
    ).toBeVisible();
    expect(screen.queryByText(/not-a-real-provider/)).not.toBeInTheDocument();
  });

  it.each(["oauth=unknown", "oauth="])("explains the bounded outcome %j", async (search) => {
    navigation.searchParams = new URLSearchParams(search);
    renderChannels();

    expect(
      screen.getByText(
        "The provider connection ended with an unrecognized result. Start connecting again.",
      ),
    ).toBeVisible();
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/channels"));
  });

  it("starts OAuth when re-authentication is available", async () => {
    queryResults.capabilities.data = [
      {
        ...connectedAccount.capabilities,
        connect_available: true,
        platform: "youtube",
      },
    ];
    queryResults.platforms.data = [youtubeAccount];
    renderChannels();

    const row = within(screen.getByTestId(`channel-row-${youtubeAccount.id}`));
    const trigger = row.getByRole("button", {
      name: "Authentication expired — reconnection required",
    });
    fireEvent.pointerDown(trigger);
    fireEvent.click(trigger);
    fireEvent.click(await screen.findByRole("menuitem", { name: "Re-authenticate" }));

    await waitFor(() =>
      expect(queryMutations.oauth.mutateAsync).toHaveBeenCalledWith({ platform: "youtube" }),
    );
  });

  it("shows the suspended message when starting OAuth fails", async () => {
    queryMutations.oauth.mutateAsync.mockRejectedValueOnce(
      new ApiError(new Response(null, { status: 403 }), {
        error: {
          code: "workspace_suspended",
          message: "This workspace is suspended.",
          request_id: "req_test",
          retryable: false,
          details: [{ code: "workspace_suspended", message: "internal operator note" }],
        },
      }),
    );
    renderChannels();

    fireEvent.click(screen.getByRole("button", { name: "Add account" }));
    const connectButtons = await screen.findAllByRole("button", { name: "Connect" });
    fireEvent.click(connectButtons[0]);

    expect(await screen.findByText("This workspace is suspended.")).toBeInTheDocument();
    expect(screen.queryByText("An error has occurred.")).not.toBeInTheDocument();
    expect(screen.queryByText("internal operator note")).not.toBeInTheDocument();
  });
});

describe("Channels selection", () => {
  it("selects only visible channels through the table header select-all", async () => {
    queryResults.platforms.data = [connectedAccount, youtubeAccount, betaAccount];
    renderChannels();

    fireEvent.change(screen.getByLabelText("Search accounts"), {
      target: { value: "tiktok" },
    });
    expect(screen.getByText("Alpha TikTok")).toBeVisible();
    expect(screen.queryByText("Alpha YouTube")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("checkbox", { name: "Select all visible channels" }));
    await expectSelection("1 selected");
    expect(screen.getByTestId(`channel-row-${connectedAccount.id}`)).toHaveAttribute(
      "data-selected",
    );

    fireEvent.click(screen.getByRole("checkbox", { name: "Select all visible channels" }));
    await waitFor(() => expect(selectionDock()).toBeNull());
  });

  it("keeps hidden selected rows latched and restores them checked", async () => {
    queryResults.platforms.data = [connectedAccount, youtubeAccount];
    renderChannels();

    const tiktokRow = screen.getByTestId(`channel-row-${connectedAccount.id}`);
    fireEvent.click(within(tiktokRow).getByRole("checkbox", { name: "Select channel" }));
    const youtubeRow = screen.getByTestId(`channel-row-${youtubeAccount.id}`);
    fireEvent.click(within(youtubeRow).getByRole("checkbox", { name: "Select channel" }));
    await expectSelection("2 selected");

    fireEvent.change(screen.getByLabelText("Search accounts"), {
      target: { value: "tiktok" },
    });
    expect(screen.queryByTestId(`channel-row-${youtubeAccount.id}`)).not.toBeInTheDocument();
    await expectSelection("2 selected");
    expect(
      within(screen.getByTestId(`channel-row-${connectedAccount.id}`)).getByRole("checkbox", {
        name: "Select channel",
      }),
    ).toBeChecked();

    fireEvent.change(screen.getByLabelText("Search accounts"), { target: { value: "" } });
    expect(
      within(screen.getByTestId(`channel-row-${youtubeAccount.id}`)).getByRole("checkbox", {
        name: "Select channel",
      }),
    ).toBeChecked();
  });

  it("clears the selection when the Brand Profile scope changes", async () => {
    queryResults.platforms.data = [connectedAccount, betaAccount];
    renderChannels();

    fireEvent.click(
      within(screen.getByTestId(`channel-row-${betaAccount.id}`)).getByRole("checkbox", {
        name: "Select channel",
      }),
    );
    await expectSelection("1 selected");

    act(() => {
      workspace.setSelectedBrandProfileId(betaProfile.id);
    });

    await waitFor(() => expect(selectionDock()).toBeNull());
    expect(
      within(screen.getByTestId(`channel-row-${betaAccount.id}`)).getByRole("checkbox", {
        name: "Select channel",
      }),
    ).not.toBeChecked();
  });

  it("retains failed disconnects in the selection after a confirmed batch", async () => {
    queryResults.platforms.data = [connectedAccount, youtubeAccount, betaAccount];
    queryMutations.disconnect.mutateAsync.mockImplementation((id: string) =>
      id === connectedAccount.id ? Promise.resolve() : Promise.reject(new Error("failed")),
    );
    const view = renderChannels();

    fireEvent.click(screen.getByRole("checkbox", { name: "Select all visible channels" }));
    fireEvent.click(bulkActionButton());

    const confirmation = await screen.findByRole("alertdialog", {
      name: "Disconnect 3 channels?",
    });
    await act(async () => {
      fireEvent.click(within(confirmation).getByRole("button", { name: "Disconnect" }));
    });

    expect(queryMutations.disconnect.mutateAsync.mock.calls.map(([id]) => id)).toEqual([
      connectedAccount.id,
      youtubeAccount.id,
      betaAccount.id,
    ]);

    await expectSelection("2 selected");
    expect(
      within(screen.getByTestId(`channel-row-${connectedAccount.id}`)).getByRole("checkbox", {
        name: "Select channel",
      }),
    ).not.toBeChecked();
    expect(
      within(screen.getByTestId(`channel-row-${youtubeAccount.id}`)).getByRole("checkbox", {
        name: "Select channel",
      }),
    ).toBeChecked();
    expect(
      within(screen.getByTestId(`channel-row-${betaAccount.id}`)).getByRole("checkbox", {
        name: "Select channel",
      }),
    ).toBeChecked();

    act(() => {
      queryResults.platforms.data = [youtubeAccount, betaAccount];
      view.rerender(channelsElement());
    });
    expect(
      within(screen.getByTestId(`channel-row-${youtubeAccount.id}`)).getByRole("checkbox", {
        name: "Select channel",
      }),
    ).toBeChecked();

    expect(toastMock).toHaveBeenCalledWith(
      "1 of 3 channels disconnected",
      expect.objectContaining({ variant: "error" }),
    );
  });

  it("confirms bulk disconnect against the snapshot only", async () => {
    queryResults.platforms.data = [connectedAccount, youtubeAccount];
    queryMutations.disconnect.mutateAsync.mockResolvedValue(undefined);
    renderChannels();

    fireEvent.click(
      within(screen.getByTestId(`channel-row-${connectedAccount.id}`)).getByRole("checkbox", {
        name: "Select channel",
      }),
    );
    fireEvent.click(bulkActionButton());
    const confirmation = await screen.findByRole("alertdialog", {
      name: "Disconnect 1 channel?",
    });
    await act(async () => {
      fireEvent.click(within(confirmation).getByRole("button", { name: "Disconnect" }));
    });

    expect(queryMutations.disconnect.mutateAsync).toHaveBeenCalledTimes(1);
    expect(queryMutations.disconnect.mutateAsync).toHaveBeenCalledWith(connectedAccount.id);
    await waitFor(() => expect(selectionDock()).toBeNull());
    expect(toastMock).toHaveBeenCalledWith(
      "Channel disconnected",
      expect.objectContaining({ variant: "success" }),
    );
  });

  it("counts the status filter in the Filter badge", async () => {
    queryResults.platforms.data = [connectedAccount];
    renderChannels();

    const filter = screen.getByRole("button", { name: "Filter" });
    fireEvent.click(filter);
    fireEvent.click(screen.getByRole("combobox", { name: "Connection status" }));
    fireEvent.click(screen.getByRole("option", { name: "connected" }));

    await waitFor(() => expect(filter).toHaveTextContent("1"));
  });

  it("clears the selection from the pill's Deselect action", async () => {
    queryResults.platforms.data = [connectedAccount];
    renderChannels();

    fireEvent.click(screen.getByRole("checkbox", { name: "Select all visible channels" }));
    await expectSelection("1 selected");
    fireEvent.click(screen.getByRole("button", { name: "Deselect" }));

    await waitFor(() => expect(selectionDock()).toBeNull());
    expect(queryMutations.disconnect.mutateAsync).not.toHaveBeenCalled();
    expect(
      within(screen.getByTestId(`channel-row-${connectedAccount.id}`)).getByRole("checkbox", {
        name: "Select channel",
      }),
    ).not.toBeChecked();
  });
});
