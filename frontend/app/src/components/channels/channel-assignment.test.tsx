// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { TestMemoryRouter } from "@/test/router";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type {
  BrandProfile,
  OAuthSelection,
  OAuthSelectionConfirmRequest,
  PlatformAccount,
} from "@/types";
import type * as I18nModule from "@/lib/i18n";
import { ApiError } from "@/lib/api";

const alphaProfile: BrandProfile = {
  color: "#b91c1c",
  created_at: "2026-01-01T00:00:00.000Z",
  deleted_at: null,
  description: null,
  id: "00000000-0000-4000-8000-000000000001",
  name: "Alpha Brand",
  org_id: "00000000-0000-4000-8000-000000000010",
  purge_at: null,
  updated_at: "2026-01-01T00:00:00.000Z",
};

const betaProfile: BrandProfile = {
  ...alphaProfile,
  id: "00000000-0000-4000-8000-000000000002",
  name: "Beta Brand",
};

const selection: OAuthSelection = {
  accounts: [
    {
      avatar_url: null,
      display_name: "Page One",
      id: "page-one",
      username: "pageone",
    },
    {
      avatar_url: null,
      display_name: "Page Two",
      id: "page-two",
      username: null,
    },
  ],
  expires_at: "2026-10-20T15:00:00.000Z",
  id: "ticket-1",
  platform: "facebook",
};

const singleSelection: OAuthSelection = {
  ...selection,
  accounts: [selection.accounts[0]],
};

const alphaFacebookChannel: PlatformAccount = {
  avatar_url: null,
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
    platform: "facebook",
    publish: false,
    reply: false,
  },
  connection_status: "connected",
  created_at: "2026-01-01T00:00:00.000Z",
  display_name: "Alpha Facebook",
  id: "00000000-0000-4000-8000-000000000101",
  last_synced_at: null,
  org_id: alphaProfile.org_id,
  platform: "facebook",
  platform_user_id: "page-alpha",
  rate_limit_budget: null,
  scopes: [],
  token_expires_at: null,
  updated_at: "2026-01-01T00:00:00.000Z",
  username: null,
};

const workspace = vi.hoisted(() => ({
  brandProfiles: [] as BrandProfile[],
  integrations: [] as PlatformAccount[],
}));

const queryState = vi.hoisted(() => ({
  error: null as Error | null,
  selection: null as OAuthSelection | null,
}));

interface ConfirmSelectionOptions {
  onError?: (error: Error) => void;
  onSuccess?: () => void;
}

const actions = vi.hoisted(() => ({
  confirmMutate:
    vi.fn<
      (
        variables: { selectionId: string; input: OAuthSelectionConfirmRequest },
        options?: ConfirmSelectionOptions,
      ) => void
    >(),
  cancelMutate: vi.fn(),
  onClose: vi.fn(),
  onSuccess: vi.fn(),
}));

vi.mock("@/context/workspace.context", () => ({
  useWorkspace: () => workspace,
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
    }),
  };
});
vi.mock("@/lib/queries", () => ({
  useCancelOAuthSelection: () => ({ isPending: false, mutate: actions.cancelMutate }),
  useConfirmOAuthSelection: () => ({ isPending: false, mutate: actions.confirmMutate }),
  useOAuthSelection: () => ({
    data: queryState.selection,
    error: queryState.error,
    isError: queryState.error !== null,
    isLoading: false,
  }),
}));

import { ChannelAssignment } from "./channel-assignment";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  workspace.brandProfiles = [];
  workspace.integrations = [];
  queryState.error = null;
  queryState.selection = null;
});

function renderAssignment() {
  return render(
    <TestMemoryRouter>
      <ChannelAssignment
        selectionId="ticket-1"
        onClose={actions.onClose}
        onSuccess={actions.onSuccess}
      />
    </TestMemoryRouter>,
  );
}

describe("Channel assignment", () => {
  it("requires an account and an eligible Brand Profile before connecting", () => {
    queryState.selection = selection;
    workspace.brandProfiles = [alphaProfile, betaProfile];
    workspace.integrations = [alphaFacebookChannel];
    renderAssignment();

    expect(screen.queryByRole("radio", { name: /Alpha Brand/ })).not.toBeInTheDocument();
    const connect = screen.getByRole("button", { name: "Connect Channel" });
    expect(connect).toBeDisabled();

    fireEvent.click(screen.getByText("Page Two"));
    fireEvent.click(screen.getByText("Beta Brand"));
    expect(connect).toBeEnabled();

    fireEvent.click(connect);
    expect(actions.confirmMutate).toHaveBeenCalledWith(
      {
        input: { account_id: "page-two", brand_profile_id: betaProfile.id },
        selectionId: "ticket-1",
      },
      expect.objectContaining({ onSuccess: expect.any(Function), onError: expect.any(Function) }),
    );

    actions.confirmMutate.mock.calls[0]?.[1]?.onSuccess?.();
    expect(actions.onSuccess).toHaveBeenCalledWith();
  });

  it("shows the connected account limit when confirming fails", () => {
    queryState.selection = selection;
    workspace.brandProfiles = [alphaProfile, betaProfile];
    workspace.integrations = [alphaFacebookChannel];
    renderAssignment();

    fireEvent.click(screen.getByText("Page Two"));
    fireEvent.click(screen.getByText("Beta Brand"));
    fireEvent.click(screen.getByRole("button", { name: "Connect Channel" }));

    const error = new ApiError(new Response(null, { status: 403 }), {
      error: {
        code: "connected_account_limit_reached",
        message: "Connected account limit reached (3/3). Disconnect an account first.",
        request_id: "req_test",
        retryable: false,
        details: [
          {
            code: "connected_account_limit_reached",
            actual: 3,
            limit: 3,
            message: "This workspace can connect at most 3 accounts on its current plan.",
          },
        ],
      },
    });
    act(() => actions.confirmMutate.mock.calls[0]?.[1]?.onError?.(error));

    expect(
      screen.getByText(
        "Connected account limit reached (3/3). Disconnect an account before connecting another.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("This workspace can connect at most 3 accounts on its current plan."),
    ).not.toBeInTheDocument();
  });

  it("distinguishes a missing Brand Profile from an expired selection", () => {
    queryState.selection = selection;
    workspace.brandProfiles = [alphaProfile, betaProfile];
    renderAssignment();

    fireEvent.click(screen.getByText("Page Two"));
    fireEvent.click(screen.getByText("Beta Brand"));
    fireEvent.click(screen.getByRole("button", { name: "Connect Channel" }));

    const profileError = new ApiError(new Response(null, { status: 404 }), {
      error: {
        code: "not_found",
        message: "The brand profile was not found.",
        request_id: "req_test",
        retryable: false,
        details: [
          {
            code: "not_found",
            field: "brand_profile",
            message: "The brand profile was not found.",
          },
        ],
      },
    });
    act(() => actions.confirmMutate.mock.calls[0]?.[1]?.onError?.(profileError));

    expect(
      screen.getByText(
        "That Brand Profile is no longer available. Choose another active Brand Profile or create a new one.",
      ),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByText("Alpha Brand"));
    expect(
      screen.queryByText(
        "That Brand Profile is no longer available. Choose another active Brand Profile or create a new one.",
      ),
    ).not.toBeInTheDocument();
  });

  it("explains a deleted Brand Profile as a profile choice", () => {
    queryState.selection = selection;
    workspace.brandProfiles = [alphaProfile, betaProfile];
    renderAssignment();

    fireEvent.click(screen.getByText("Page Two"));
    fireEvent.click(screen.getByText("Beta Brand"));
    fireEvent.click(screen.getByRole("button", { name: "Connect Channel" }));

    const profileError = new ApiError(new Response(null, { status: 409 }), {
      error: {
        code: "brand_profile_deleted",
        message: "The brand profile is deleted and cannot accept new data.",
        request_id: "req_test",
        retryable: false,
        details: [],
      },
    });
    act(() => actions.confirmMutate.mock.calls[0]?.[1]?.onError?.(profileError));

    expect(
      screen.getByText(
        "That Brand Profile has been deleted. Pick another active Brand Profile or create a new one.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(
        "The connection setup expired or is no longer available. Start connecting the Channel again.",
      ),
    ).not.toBeInTheDocument();
  });

  it("explains an expired selection as a connect retry", () => {
    queryState.selection = selection;
    workspace.brandProfiles = [alphaProfile, betaProfile];
    renderAssignment();

    fireEvent.click(screen.getByText("Page Two"));
    fireEvent.click(screen.getByText("Beta Brand"));
    fireEvent.click(screen.getByRole("button", { name: "Connect Channel" }));

    const selectionError = new ApiError(new Response(null, { status: 404 }), {
      error: {
        code: "not_found",
        message: "The OAuth account selection does not exist or has expired.",
        request_id: "req_test",
        retryable: false,
        details: [],
      },
    });
    act(() => actions.confirmMutate.mock.calls[0]?.[1]?.onError?.(selectionError));

    expect(
      screen.getByText(
        "The connection setup expired or is no longer available. Start connecting the Channel again.",
      ),
    ).toBeInTheDocument();
  });

  it("explains a missing selection as a connect retry when loading fails", () => {
    queryState.error = new ApiError(new Response(null, { status: 404 }), {
      error: {
        code: "not_found",
        message: "The OAuth account selection does not exist or has expired.",
        request_id: "req_test",
        retryable: false,
        details: [],
      },
    });
    renderAssignment();

    expect(
      screen.getByText(
        "The connection setup expired or is no longer available. Start connecting the Channel again.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Each Brand Profile can hold one Channel. A Profile that already owns a different one is unavailable.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/one Channel Channel/)).not.toBeInTheDocument();
    expect(
      screen.queryByText("The OAuth account selection does not exist or has expired."),
    ).not.toBeInTheDocument();
  });

  it("allows the existing owner to refresh a reconnected Channel", () => {
    queryState.selection = singleSelection;
    workspace.brandProfiles = [alphaProfile, betaProfile];
    workspace.integrations = [
      { ...alphaFacebookChannel, platform_user_id: singleSelection.accounts[0].id },
    ];
    renderAssignment();

    expect(screen.getByText("Reconnect this Channel")).toBeVisible();
    expect(screen.queryByRole("radio", { name: /Beta Brand/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Alpha Brand"));
    expect(screen.getByRole("button", { name: "Connect Channel" })).toBeEnabled();
  });
});
