// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useLocation, useRouter } from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { writeCookieConsent } from "@medias/ui/cookie-consent";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import { Effect } from "effect";
import { useEffect } from "react";
import { http, HttpResponse } from "msw/http";
import { setupServer } from "msw/node";
import { passthrough } from "msw/utils/passthrough";
import {
  ApiError,
  getPlatformPublishingRequirements,
  getPost,
  updatePost,
  schedulePost,
} from "@/lib/api";
import type * as ApiModule from "@/lib/api";

import { AppAuthProvider, useMediasAuth } from "@/components/auth/auth-provider";
import { WorkspaceProvider } from "@/context/workspace.context";
import { createAssetUpload, type AssetUploadTask, type UploadAssetFileOptions } from "@/lib/upload";
import type {
  Asset,
  BrandProfile,
  CreatePostInput,
  PlatformAccount,
  Post,
  PublishingPreferences,
  TikTokPublishingRequirements,
} from "@/types";

import { Composer, type ComposerProps } from "./composer";
import { authClient } from "@/lib/auth-client";
import { I18nProvider } from "@/lib/i18n";
import { useWorkspaceNavigate } from "@/lib/navigation";
import { queryKeys } from "@/lib/queries";
import { contractSuccessBody } from "@/test/contract-fixtures";
import { TestMemoryRouter } from "@/test/router";

vi.mock("@/lib/upload", async (importActual) => {
  const actual = await importActual<object>();
  return { ...actual, createAssetUpload: vi.fn() };
});

const apiControl = vi.hoisted(() => ({
  deleteAssetCalls: [] as Parameters<(typeof ApiModule)["deleteAsset"]>[],
  getPostImplementation: undefined as undefined | typeof getPost,
  updatePostImplementation: undefined as undefined | typeof updatePost,
}));
const toastControl = vi.hoisted(() => ({ toast: vi.fn() }));
const createdPosts: Extract<CreatePostInput, { brand_profile_id: string }>[] = [];
const postCreationServer = setupServer(
  http.post("http://localhost:8787/api/v1/posts", async ({ request }) => {
    const body = (await request.json()) as Extract<CreatePostInput, { brand_profile_id: string }>;
    if (body.default_text !== "draft survives owner adoption") return undefined;
    createdPosts.push(body);
    return HttpResponse.json(
      {
        ...contractSuccessBody<Post>("createPost"),
        brand_profile_id: body.brand_profile_id,
        default_text: body.default_text,
      },
      { status: 201 },
    );
  }),
  http.all("http://localhost:8787/api/*", () => passthrough()),
  http.post("/__frontend-telemetry", () => new HttpResponse(null, { status: 204 })),
);

vi.mock("@medias/ui/toast", async (original) => ({
  ...(await original<object>()),
  toast: toastControl.toast,
}));

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof ApiModule>()),
  getPlatformPublishingRequirements: vi.fn(),
  deleteAsset: (...args: Parameters<(typeof ApiModule)["deleteAsset"]>) => {
    apiControl.deleteAssetCalls.push(args);
    return Effect.succeed(undefined);
  },
  getPost: vi.fn((...args: Parameters<typeof getPost>) => {
    const implementation = apiControl.getPostImplementation;
    if (!implementation) throw new Error("getPost response is not configured");
    return implementation(...args);
  }),
  getPublishingPreferences: vi.fn(),
  updatePost: vi.fn((...args: Parameters<typeof updatePost>) => {
    const implementation = apiControl.updatePostImplementation;
    if (!implementation) throw new Error("updatePost response is not configured");
    return implementation(...args);
  }),
  schedulePost: vi.fn(),
}));

function RouterNavigationSync() {
  const router = useRouter();
  useEffect(
    () =>
      router.history.subscribe(({ action }) => {
        void router.load({ action });
      }),
    [router],
  );
  return null;
}

function PathProbe() {
  const pathname = useLocation({ select: (location) => location.pathname });
  return <output aria-label="Router path">{pathname}</output>;
}

function RoutedComposer(props: Omit<ComposerProps, "onNavigate">) {
  const navigate = useWorkspaceNavigate();
  return (
    <>
      <RouterNavigationSync />
      <Composer {...props} onNavigate={navigate} />
      <PathProbe />
    </>
  );
}

function apiFailure(status: number, code: string, message: string) {
  return new ApiError(new Response(null, { status }), {
    error: {
      code,
      details: [],
      message,
      request_id: "request-1",
      retryable: false,
    },
  });
}

const cancelledUploadTasks = new WeakSet<AssetUploadTask>();
const uploadControl = {
  cancelCalls: 0,
  interactive: false,
  pauseCalls: 0,
  reject: undefined as undefined | ((error: Error) => void),
  resolve: undefined as undefined | ((asset: Asset) => void),
  resumeCalls: 0,
};

function controlledUploadTask(options: UploadAssetFileOptions): AssetUploadTask {
  const { promise, reject, resolve } = Promise.withResolvers<Asset>();
  uploadControl.reject = reject;
  uploadControl.resolve = resolve;
  const task: AssetUploadTask = {
    cancel: () => {
      uploadControl.cancelCalls += 1;
      cancelledUploadTasks.add(task);
      if (uploadControl.interactive) options.onStatusChange?.("cancelled");
      return Promise.resolve();
    },
    pause: () => {
      uploadControl.pauseCalls += 1;
      if (uploadControl.interactive) options.onStatusChange?.("paused");
    },
    resume: () => {
      uploadControl.resumeCalls += 1;
      if (uploadControl.interactive) options.onStatusChange?.("uploading");
    },
    result: promise,
  };
  return task;
}

function resetUploadControl(): void {
  uploadControl.cancelCalls = 0;
  uploadControl.interactive = false;
  uploadControl.pauseCalls = 0;
  uploadControl.reject = undefined;
  uploadControl.resolve = undefined;
  uploadControl.resumeCalls = 0;
}

function ProfileSwitchProbe({ profileId }: { profileId: string }) {
  const { brandProfileId, setBrandProfileId } = useMediasAuth();
  return (
    <>
      <button onClick={() => setBrandProfileId(profileId)}>switch-profile</button>
      <button onClick={() => setBrandProfileId(null)}>switch-all</button>
      <output aria-label="Collection profile">{brandProfileId ?? "all"}</output>
    </>
  );
}

async function openChannelTab(name: string) {
  fireEvent.click(await screen.findByRole("tab", { name: new RegExp(name) }));
}

function composerTextarea() {
  return screen.getByPlaceholderText(/what do you want to publish/i);
}

function renderComposer(
  options: {
    initialPostId?: string;
    initialDate?: ComposerProps["initialDate"];
    post?: Post;
    accounts?: PlatformAccount[];
    capabilities?: ReturnType<typeof platformCapability>[];
    brandProfiles?: BrandProfile[];
    collectionProfileId?: string | null;
    onNavigate?: ComposerProps["onNavigate"];
    requirements?: TikTokPublishingRequirements | null;
    preferences?: PublishingPreferences;
  } = {},
) {
  const collectionProfileId =
    options.collectionProfileId === undefined && options.initialPostId === undefined
      ? options.brandProfiles?.[0]?.id
      : options.collectionProfileId;
  if (
    collectionProfileId &&
    options.brandProfiles?.some((profile) => profile.id === collectionProfileId)
  ) {
    writeCookieConsent({ functional: true });
    window.localStorage.setItem(
      "medias.selected-brand-profile.user-1.personal",
      collectionProfileId,
    );
  }
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  queryClient.setQueryDefaults(queryKeys.posts(), { staleTime: Infinity });
  queryClient.setQueryDefaults(queryKeys.platforms(), { staleTime: Infinity });
  queryClient.setQueryDefaults(queryKeys.platformCapabilities(), { staleTime: Infinity });
  queryClient.setQueryData(queryKeys.platforms(), options.accounts ?? []);
  queryClient.setQueryData(queryKeys.platformCapabilities(), options.capabilities ?? []);
  queryClient.setQueryDefaults(queryKeys.publishingPreferences(), { staleTime: Infinity });
  queryClient.setQueryData(
    queryKeys.publishingPreferences(),
    options.preferences ?? {
      email_available: false,
      notifications: {
        channels: { email: { enabled: false, recipients: [] } },
        events: { channel_disconnected: false, publication_failed: false },
      },
      signature_templates: [],
      timezone: null,
      updated_at: "2026-01-01T00:00:00.000Z",
    },
  );
  vi.mocked(getPlatformPublishingRequirements).mockImplementation(() =>
    options.requirements
      ? Effect.succeed(options.requirements)
      : Effect.fail(
          new ApiError(new Response(null, { status: 503 }), {
            error: {
              code: "provider_unavailable",
              details: [],
              message: "Creator information unavailable",
              request_id: "req_test",
              retryable: true,
            },
          }),
        ),
  );
  if (options.brandProfiles) {
    queryClient.setQueryDefaults(queryKeys.brandProfiles(), { staleTime: Infinity });
    queryClient.setQueryData(queryKeys.brandProfiles(), options.brandProfiles);
  }
  const initialPost = options.post;
  if (initialPost) {
    queryClient.setQueryData(queryKeys.post(initialPost.id), initialPost);
    apiControl.getPostImplementation = () => Effect.succeed(initialPost);
  }
  const view = render(
    <QueryClientProvider client={queryClient}>
      <I18nProvider>
        <AppAuthProvider>
          <WorkspaceProvider>
            <TestMemoryRouter>
              <RoutedComposer
                initialPostId={options.initialPostId}
                initialDate={options.initialDate}
              />
            </TestMemoryRouter>
            <ProfileSwitchProbe profileId="profile-b" />
          </WorkspaceProvider>
        </AppAuthProvider>
      </I18nProvider>
    </QueryClientProvider>,
  );
  return { ...view, queryClient };
}

const futureSessionExpiry = new Date("2099-07-18T16:00:00Z");

beforeAll(() => {
  postCreationServer.listen({ onUnhandledFrame: "error" });
});

afterAll(() => {
  postCreationServer.close();
});

beforeEach(() => {
  createdPosts.length = 0;
  vi.spyOn(authClient, "getSession").mockResolvedValue({
    session: { expiresAt: futureSessionExpiry, id: "session-1", userId: "user-1" },
    user: { email: "user@example.com", id: "user-1" },
  });
  vi.mocked(createAssetUpload).mockReset().mockImplementation(controlledUploadTask);
  vi.mocked(getPost).mockReset();
  vi.mocked(updatePost).mockReset();
  vi.mocked(schedulePost).mockReset();
  apiControl.deleteAssetCalls.length = 0;
  resetUploadControl();
  toastControl.toast.mockReset();
  apiControl.getPostImplementation = undefined;
  apiControl.updatePostImplementation = () =>
    Effect.succeed({ ...hydratedPost, revision: hydratedPost.revision + 1 });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
  window.sessionStorage.clear();
  document.cookie = "medias-consent=; Path=/; Max-Age=0";
  document.documentElement.removeAttribute("data-cookie-functional");
  document.documentElement.removeAttribute("data-cookie-decided");
});

const hydratedPost: Post = {
  analytics: null,
  distribution_analytics: [],
  queue_membership: null,
  id: "post-hydrated",
  org_id: "org-1",
  brand_profile_id: "profile-a",
  title: "",
  default_text: "Hydrated server draft",
  status: "draft",
  revision: 1,
  attachments: [],
  targets: [],
  distributions: [],
  created_at: "2026-10-01T10:00:00.000Z",
  updated_at: "2026-10-01T10:00:00.000Z",
};

function platformCapability(
  platform: PlatformAccount["platform"],
  maxCaptionLength: number | null,
) {
  return {
    accepted_mime_types: [],
    analytics: false,
    asset_types: [],
    comments: false,
    connect_available: true,
    max_caption_length: maxCaptionLength,
    max_file_size: null,
    max_hashtags: null,
    max_media_count: null,
    max_video_duration_sec: null,
    min_media_count: 0,
    multi_asset_types: [],
    notes: [],
    platform,
    publish: true,
    reply: false,
  };
}

const instagramAccount: PlatformAccount = {
  avatar_url: null,
  username: null,
  brand_profile_id: "profile-b",
  capabilities: platformCapability("instagram", 12),
  connection_status: "connected",
  created_at: "2026-01-01T00:00:00.000Z",
  display_name: "Alpha Instagram",
  id: "00000000-0000-4000-8000-000000000021",
  last_synced_at: null,
  org_id: "org-1",
  platform: "instagram",
  platform_user_id: "alpha-instagram",
  rate_limit_budget: null,
  scopes: [],
  token_expires_at: null,
  updated_at: "2026-01-01T00:00:00.000Z",
};

const composerProfiles: BrandProfile[] = ["profile-a", "profile-b"].map((id, index) => ({
  id,
  name: index === 0 ? "Alpha Brand" : "Beta Brand",
  org_id: "org-1",
  description: null,
  color: "#b91c1c",
  deleted_at: null,
  purge_at: null,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
}));

describe("Composer default ownership", () => {
  it("requires an explicit owner in a multi-profile workspace instead of preselecting the first profile", async () => {
    renderComposer({ brandProfiles: composerProfiles, collectionProfileId: null });
    expect(screen.getByRole("region", { name: "Post content" })).toBeInTheDocument();
    expect(
      await screen.findByText("Choose a Brand Profile to compose, schedule, or publish."),
    ).toBeInTheDocument();
    fireEvent.pointerDown(await screen.findByRole("button", { name: "Choose Brand Profiles" }));
    expect(await screen.findByRole("menuitemcheckbox", { name: "Alpha Brand" })).not.toBeChecked();
    expect(screen.getByRole("menuitemcheckbox", { name: "Beta Brand" })).not.toBeChecked();
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    expect(screen.getByLabelText("Collection profile")).toHaveTextContent("all");

    fireEvent.click(screen.getByRole("button", { name: "switch-profile" }));
    await waitFor(() =>
      expect(screen.getByLabelText("Collection profile")).toHaveTextContent("profile-b"),
    );
    fireEvent.pointerDown(await screen.findByRole("button", { name: "Beta Brand" }));
    expect(await screen.findByRole("menuitemcheckbox", { name: "Beta Brand" })).toBeChecked();
    expect(screen.getByRole("menuitemcheckbox", { name: "Alpha Brand" })).not.toBeChecked();
  });

  it("adopts a picked destination profile as owner without losing typed text", async () => {
    writeCookieConsent({ functional: true });
    window.localStorage.setItem(
      "medias.composer.v2.personal::profile-b::new",
      JSON.stringify({
        version: 2,
        updatedAt: "2026-10-01T12:00:00.000Z",
        sharedContent: "older beta recovery",
        scheduleDate: "",
        attachments: [],
        removedAssetIds: [],
        channelOverrides: {},
        attachmentOverrides: {},
        profileIds: ["profile-b"],
        selectedChannelIds: [],
        profileCopies: {},
      }),
    );
    renderComposer({ brandProfiles: composerProfiles, collectionProfileId: null });
    const textarea = composerTextarea();
    await waitFor(() => expect(textarea).toBeEnabled());
    fireEvent.change(textarea, { target: { value: "draft survives owner adoption" } });

    fireEvent.pointerDown(await screen.findByRole("button", { name: "Choose Brand Profiles" }));
    fireEvent.click(await screen.findByRole("menuitemcheckbox", { name: "Beta Brand" }));
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });

    await waitFor(() =>
      expect(window.localStorage.getItem("medias.composer.v2.personal::profile-b::new")).toContain(
        "draft survives owner adoption",
      ),
    );
    await waitFor(() =>
      expect(window.localStorage.getItem("medias.composer.v2.personal::all::new")).toBeNull(),
    );
    expect(textarea).toHaveValue("draft survives owner adoption");
    expect(await screen.findByRole("button", { name: "Beta Brand" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save Draft" }));
    await waitFor(() => expect(createdPosts).toHaveLength(1));
    expect(createdPosts[0]).toMatchObject({
      brand_profile_id: "profile-b",
      default_text: "draft survives owner adoption",
    });
  });

  it("restores the adopted profile recovery when the current composer is empty", async () => {
    writeCookieConsent({ functional: true });
    window.localStorage.setItem(
      "medias.composer.v2.personal::profile-b::new",
      JSON.stringify({
        version: 2,
        updatedAt: "2026-10-01T12:00:00.000Z",
        sharedContent: "beta recovery draft",
        scheduleDate: "",
        attachments: [],
        removedAssetIds: [],
        channelOverrides: {},
        attachmentOverrides: {},
        profileIds: ["profile-b"],
        selectedChannelIds: [],
        profileCopies: {},
      }),
    );
    renderComposer({ brandProfiles: composerProfiles, collectionProfileId: null });
    const textarea = composerTextarea();
    await waitFor(() => expect(textarea).toBeEnabled());

    fireEvent.pointerDown(await screen.findByRole("button", { name: "Choose Brand Profiles" }));
    fireEvent.click(await screen.findByRole("menuitemcheckbox", { name: "Beta Brand" }));
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });

    await waitFor(() => expect(textarea).toHaveValue("beta recovery draft"));
    expect(window.localStorage.getItem("medias.composer.v2.personal::profile-b::new")).toContain(
      "beta recovery draft",
    );
  });

  it("uses a reopened Post's owner without changing the collection filter", async () => {
    renderComposer({
      brandProfiles: composerProfiles,
      initialPostId: hydratedPost.id,
      post: { ...hydratedPost, brand_profile_id: "profile-b" },
    });
    await waitFor(() => expect(composerTextarea()).toHaveValue(hydratedPost.default_text));
    expect(screen.getByLabelText("Collection profile")).toHaveTextContent("all");
    fireEvent.pointerDown(await screen.findByRole("button", { name: "Beta Brand" }));
    expect(await screen.findByRole("menuitemcheckbox", { name: "Beta Brand" })).toBeChecked();
    expect(screen.getByRole("menuitemcheckbox", { name: "Alpha Brand" })).not.toBeChecked();
  });
});

describe("Composer recovery consent", () => {
  it("stays editable for a new composition when functional consent was never given", async () => {
    renderComposer();

    const textarea = composerTextarea();
    await waitFor(() => expect(textarea).toBeEnabled());
    fireEvent.change(textarea, { target: { value: "draft without consent" } });
    expect(textarea).toHaveValue("draft without consent");
    expect(
      screen.getByText(
        "Unsaved changes are not kept in this browser; interrupted uploads must be restarted.",
      ),
    ).toBeVisible();
  });

  it("stays editable after hydrating a saved Post when functional consent is rejected", async () => {
    writeCookieConsent({ functional: false });
    renderComposer({ initialPostId: hydratedPost.id, post: hydratedPost });

    const textarea = composerTextarea();
    await waitFor(() => expect(textarea).toHaveValue("Hydrated server draft"));
    await waitFor(() => expect(textarea).toBeEnabled());
  });

  it("restores the current namespace's recovery record when functional consent arrives later", async () => {
    renderComposer();
    const textarea = composerTextarea();
    await waitFor(() => expect(textarea).toBeEnabled());

    window.localStorage.setItem(
      "medias.composer.v2.personal::all::new",
      JSON.stringify({
        version: 2,
        updatedAt: "2026-10-01T12:00:00.000Z",
        sharedContent: "Recovered paragraph",
        scheduleDate: "",
        attachments: [],
        removedAssetIds: [],
        channelOverrides: {},
        attachmentOverrides: {},
        profileIds: [],
        selectedChannelIds: [],
        profileCopies: {},
      }),
    );
    act(() => {
      writeCookieConsent({ functional: true });
    });

    await waitFor(() => expect(textarea).toHaveValue("Recovered paragraph"));
    await waitFor(() => expect(textarea).toBeEnabled());
  });

  it.each(["Recovered footer", null])(
    "restores the saved signature snapshot %s instead of the current default",
    async (signature) => {
      const account = { ...instagramAccount, brand_profile_id: "profile-a" };
      window.localStorage.setItem(
        "medias.composer.v2.personal::profile-a::post-hydrated",
        JSON.stringify({
          version: 2,
          updatedAt: "2026-10-01T12:00:00.000Z",
          sharedContent: "Recovered composition",
          scheduleDate: "",
          attachments: [],
          removedAssetIds: [],
          channelOverrides: {
            [account.id]: { content: "", hasOverride: false, settings: {}, signature },
          },
          attachmentOverrides: {},
          profileIds: ["profile-a"],
          selectedChannelIds: [account.id],
          profileCopies: {},
        }),
      );
      writeCookieConsent({ functional: true });
      vi.mocked(updatePost).mockReturnValue(Effect.succeed(hydratedPost));
      renderComposer({
        initialPostId: hydratedPost.id,
        post: hydratedPost,
        brandProfiles: composerProfiles,
        accounts: [account],
        preferences: {
          timezone: null,
          signature_templates: [
            {
              id: "00000000-0000-4000-8000-000000000901",
              body: "New default footer",
              name: "Default",
              is_default: true,
              position: 0,
            },
          ],
          email_available: false,
          notifications: {
            channels: { email: { enabled: false, recipients: [] } },
            events: { channel_disconnected: false, publication_failed: false },
          },
          updated_at: "2026-10-01T10:00:00.000Z",
        },
      });

      await waitFor(() => expect(composerTextarea()).toHaveValue("Recovered composition"));
      expect(screen.queryByText("New default footer")).not.toBeInTheDocument();
      expect(signature === null ? null : screen.getByText(signature).textContent).toBe(signature);
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() => expect(updatePost).toHaveBeenCalled());
      expect(vi.mocked(updatePost).mock.lastCall?.[2].targets?.[0]?.signature).toBe(signature);
    },
  );
});

describe("Composer caption counter", () => {
  it("marks a Channel counter when its signature pushes the caption past the limit", async () => {
    const account = { ...instagramAccount, brand_profile_id: "profile-a" };
    window.localStorage.setItem(
      "medias.composer.v2.personal::profile-a::post-hydrated",
      JSON.stringify({
        version: 2,
        updatedAt: "2026-10-01T12:00:00.000Z",
        sharedContent: "Recovered composition",
        scheduleDate: "",
        attachments: [],
        removedAssetIds: [],
        channelOverrides: {
          [account.id]: {
            content: "short",
            hasOverride: true,
            settings: {},
            signature: "Long footer",
          },
        },
        attachmentOverrides: {},
        profileIds: ["profile-a"],
        selectedChannelIds: [account.id],
        profileCopies: {},
      }),
    );
    writeCookieConsent({ functional: true });
    renderComposer({
      initialPostId: hydratedPost.id,
      post: hydratedPost,
      brandProfiles: composerProfiles,
      accounts: [account],
      capabilities: [platformCapability("instagram", 12)],
    });

    await waitFor(() => expect(composerTextarea()).toHaveValue("Recovered composition"));
    expect(screen.getAllByText(/\/12 characters/).at(-1)).toHaveClass("text-red");
  });
});

describe("Composer and collection scope", () => {
  it("keeps the composition when the collection profile changes", async () => {
    renderComposer({ brandProfiles: composerProfiles });
    const textarea = composerTextarea();
    await waitFor(() => expect(textarea).toBeEnabled());

    fireEvent.change(textarea, { target: { value: "aggregate draft" } });
    fireEvent.click(screen.getByRole("button", { name: "switch-profile" }));
    await waitFor(() =>
      expect(screen.getByLabelText("Collection profile")).toHaveTextContent("profile-b"),
    );
    expect(textarea).toHaveValue("aggregate draft");

    fireEvent.change(textarea, { target: { value: "profile b draft" } });
    fireEvent.click(screen.getByRole("button", { name: "switch-all" }));
    await waitFor(() =>
      expect(screen.getByLabelText("Collection profile")).toHaveTextContent("all"),
    );
    expect(textarea).toHaveValue("profile b draft");
  });

  it("visibly dedupes same-fingerprint file selections", async () => {
    const { container } = renderComposer({ brandProfiles: composerProfiles });
    await waitFor(() => expect(composerTextarea()).toBeEnabled());
    await screen.findByRole("button", { name: "Alpha Brand" });

    const fileInput = container.querySelector<HTMLInputElement>('input[type="file"]');
    expect(fileInput).not.toBeNull();
    fireEvent.change(fileInput!, {
      target: {
        files: [
          new File(["same"], "clip.mp4", { lastModified: 123, type: "video/mp4" }),
          new File(["same"], "clip.mp4", { lastModified: 123, type: "video/mp4" }),
        ],
      },
    });

    await waitFor(() =>
      expect(
        [...container.querySelectorAll("span.truncate")].filter((element) =>
          element.textContent?.includes("clip.mp4"),
        ),
      ).toHaveLength(1),
    );
    expect(toastControl.toast).toHaveBeenCalledWith(
      "clip.mp4 is already attached. The duplicate was not added.",
      expect.objectContaining({ variant: "warning" }),
    );
  });

  it("keeps two different rapid file selections", async () => {
    const { container } = renderComposer({ brandProfiles: composerProfiles });
    await waitFor(() => expect(composerTextarea()).toBeEnabled());

    const fileInput = container.querySelector<HTMLInputElement>('input[type="file"]');
    fireEvent.change(fileInput!, {
      target: {
        files: [
          new File(["first"], "cover.png", { lastModified: 123, type: "image/png" }),
          new File(["second"], "clip.mp4", { lastModified: 123, type: "video/mp4" }),
        ],
      },
    });

    expect(await screen.findByText(/cover\.png/)).toBeVisible();
    expect(await screen.findByText(/clip\.mp4/)).toBeVisible();
    expect(vi.mocked(createAssetUpload)).toHaveBeenCalledTimes(2);
    expect(toastControl.toast).not.toHaveBeenCalledWith(
      expect.stringContaining("is already attached"),
      expect.anything(),
    );
  });

  it("keeps Pause and Cancel visible and labelled with the picked filename at rest", async () => {
    renderComposer({ brandProfiles: composerProfiles });
    await waitFor(() => expect(composerTextarea()).toBeEnabled());

    fireEvent.change(screen.getByLabelText("Add Media"), {
      target: { files: [new File(["bytes"], "clip.mp4", { type: "video/mp4" })] },
    });

    const pause = await screen.findByRole("button", { name: "Pause upload of clip.mp4" });
    const cancel = screen.getByRole("button", { name: "Cancel upload of clip.mp4" });
    expect(pause.parentElement?.className).not.toContain("opacity-0");
    expect(cancel.parentElement?.className).not.toContain("opacity-0");
  });

  it("exercises pause, resume, and cancel through focusable tile controls", async () => {
    uploadControl.interactive = true;
    renderComposer({ brandProfiles: composerProfiles });
    await waitFor(() => expect(composerTextarea()).toBeEnabled());

    fireEvent.change(screen.getByLabelText("Add Media"), {
      target: { files: [new File(["bytes"], "clip.mp4", { type: "video/mp4" })] },
    });
    const pause = await screen.findByRole("button", { name: "Pause upload of clip.mp4" });
    pause.focus();
    expect(pause).toHaveFocus();
    fireEvent.click(pause);
    expect(uploadControl.pauseCalls).toBe(1);

    const resume = await screen.findByRole("button", { name: "Resume upload of clip.mp4" });
    resume.focus();
    expect(resume).toHaveFocus();
    fireEvent.click(resume);
    expect(uploadControl.resumeCalls).toBe(1);

    const cancel = await screen.findByRole("button", { name: "Cancel upload of clip.mp4" });
    cancel.focus();
    expect(cancel).toHaveFocus();
    fireEvent.click(cancel);
    expect(uploadControl.cancelCalls).toBe(1);
    expect(screen.queryByText(/clip\.mp4/)).not.toBeInTheDocument();
  });

  it("blocks media attachment immediately when every selected Channel is text-only", async () => {
    const account = { ...instagramAccount, brand_profile_id: "profile-a" };
    renderComposer({
      accounts: [account],
      brandProfiles: composerProfiles,
    });
    await waitFor(() => expect(composerTextarea()).toBeEnabled());

    fireEvent.change(screen.getByLabelText("Add Media"), {
      target: { files: [new File(["bytes"], "clip.mp4", { type: "video/mp4" })] },
    });

    expect(createAssetUpload).not.toHaveBeenCalled();
    expect(toastControl.toast).toHaveBeenCalledWith(
      "Alpha Instagram: this channel does not accept media attachments.",
      expect.objectContaining({ variant: "error" }),
    );
    expect(screen.queryByText(/clip\.mp4/)).not.toBeInTheDocument();
  });

  it("offers a labelled retry for processing-failed media while the local file remains", async () => {
    renderComposer({ brandProfiles: composerProfiles });
    await waitFor(() => expect(composerTextarea()).toBeEnabled());

    fireEvent.change(screen.getByLabelText("Add Media"), {
      target: { files: [new File(["bytes"], "clip.mp4", { type: "video/mp4" })] },
    });
    await screen.findByText(/clip\.mp4/);
    const failedAsset: Asset = {
      id: "00000000-0000-4000-8000-000000000111",
      org_id: "00000000-0000-4000-8000-000000000001",
      brand_profile_id: "00000000-0000-4000-8000-000000000002",
      uploaded_by: null,
      asset_type: "video",
      title: "clip",
      status: "failed",
      file_size: 5,
      mime_type: "video/mp4",
      width: null,
      height: null,
      duration_sec: null,
      thumbnail_url: null,
      download_url: null,
      failure: {
        code: "processing_failed",
        message: "inspection metadata: /tmp/private/input.mov exited 1",
        retryable: false,
        last_occurred_at: "2026-01-01T00:00:00.000Z",
      },
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    };
    await act(async () => uploadControl.resolve?.(failedAsset));

    expect(await screen.findByText(/could not be processed/)).toBeVisible();
    expect(screen.queryByText(/\/tmp\/private|inspection metadata/)).not.toBeInTheDocument();
    const retry = screen.getByRole("button", { name: "Retry upload of clip.mp4" });
    expect(retry.parentElement?.className).not.toContain("opacity-0");
    fireEvent.click(retry);
    fireEvent.click(retry);
    fireEvent.click(retry);
    expect(vi.mocked(createAssetUpload)).toHaveBeenCalledTimes(2);
    await act(async () =>
      uploadControl.resolve?.({
        ...failedAsset,
        failure: null,
        status: "ready",
      }),
    );
    expect(await screen.findByText("Ready")).toBeVisible();
  });

  it("names a creation-failed attachment on save and allows saving after removal", async () => {
    renderComposer({
      brandProfiles: composerProfiles,
      initialPostId: hydratedPost.id,
      post: hydratedPost,
    });
    await waitFor(() => expect(composerTextarea()).toHaveValue(hydratedPost.default_text));

    fireEvent.change(screen.getByLabelText("Add Media"), {
      target: { files: [new File(["bytes"], "clip.mp4", { type: "video/mp4" })] },
    });
    await act(async () => uploadControl.reject?.(new TypeError("network connection failed")));
    expect(await screen.findByText(/upload was interrupted/i)).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(
      await screen.findByText(
        "Attachment clip.mp4 failed. Retry or replace it, or remove it before saving.",
      ),
    ).toBeVisible();
    expect(updatePost).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Remove attachment 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(updatePost).toHaveBeenCalledTimes(1));
  });

  it("offers replace and explicit guidance for a reopened processing-failed attachment", async () => {
    const template = contractSuccessBody<Post>("getPost");
    const templateAttachment = template.attachments[0];
    if (!templateAttachment) throw new Error("getPost example attachment missing");
    const failedAsset: Asset = {
      ...templateAttachment.asset,
      brand_profile_id: "profile-a",
      failure: {
        code: "processing_failed",
        last_occurred_at: "2026-01-01T00:00:00.000Z",
        message: "inspection metadata: /tmp/private/input.png exited 1",
        retryable: false,
      },
      status: "failed",
      title: "broken.png",
    };
    renderComposer({
      brandProfiles: composerProfiles,
      initialPostId: hydratedPost.id,
      post: {
        ...hydratedPost,
        attachments: [{ ...templateAttachment, asset: failedAsset }],
      },
    });
    await waitFor(() => expect(composerTextarea()).toHaveValue(hydratedPost.default_text));

    expect(
      await screen.findByText(/could not be processed\. Export it again, then replace or remove/),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Replace attachment 1" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: /Retry upload of/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/\/tmp\/private|inspection metadata/)).not.toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Remove attachment 1 and queue unused media for deletion on save",
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(updatePost).toHaveBeenCalledTimes(1));
    expect(vi.mocked(updatePost).mock.lastCall?.[2]).toMatchObject({ attachment_ids: [] });
  });

  it("keeps an in-flight upload when the collection profile changes", async () => {
    renderComposer({ brandProfiles: composerProfiles });
    await waitFor(() => expect(composerTextarea()).toBeEnabled());
    await screen.findByRole("button", { name: "Alpha Brand" });

    fireEvent.change(screen.getByLabelText("Add Media"), {
      target: { files: [new File(["bytes"], "clip.mp4", { type: "video/mp4" })] },
    });
    expect(await screen.findByText(/clip\.mp4/)).toBeInTheDocument();
    const task = vi.mocked(createAssetUpload).mock.results[0].value as AssetUploadTask;

    fireEvent.click(screen.getByRole("button", { name: "switch-profile" }));
    await waitFor(() =>
      expect(screen.getByLabelText("Collection profile")).toHaveTextContent("profile-b"),
    );
    expect(cancelledUploadTasks.has(task)).toBe(false);
    expect(screen.getByText(/clip\.mp4/)).toBeInTheDocument();
  });
});

describe("Composer attachment ownership", () => {
  it("finishes an older ownership write before saving the latest composition", async () => {
    const ownership = Promise.withResolvers<Post>();
    const failure = new ApiError(new Response(null, { status: 503 }), {
      error: {
        code: "dependency_unavailable",
        details: [],
        message: "database unavailable",
        request_id: "req_test",
        retryable: true,
      },
    });
    const saved: Post = {
      ...hydratedPost,
      default_text: "Latest composition",
      attachments: contractSuccessBody<Post>("getPost").attachments,
    };
    vi.mocked(updatePost)
      .mockReturnValueOnce(
        Effect.tryPromise({ try: () => ownership.promise, catch: () => failure }),
      )
      .mockReturnValue(Effect.succeed(saved));
    renderComposer({
      brandProfiles: composerProfiles,
      initialPostId: hydratedPost.id,
      post: hydratedPost,
    });
    await waitFor(() => expect(composerTextarea()).toHaveValue(hydratedPost.default_text));
    fireEvent.change(screen.getByLabelText("Add Media"), {
      target: { files: [new File(["bytes"], "clip.mp4", { type: "video/mp4" })] },
    });
    const upload = vi.mocked(createAssetUpload).mock.calls[0][0];
    await act(async () => {
      await upload.onSessionStart?.(saved.attachments[0].asset_id);
    });
    await waitFor(() => expect(updatePost).toHaveBeenCalledTimes(1));
    expect(vi.mocked(updatePost).mock.calls[0]?.[2]).toMatchObject({ expected_revision: 1 });
    fireEvent.change(composerTextarea(), { target: { value: "Latest composition" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });
    expect(updatePost).toHaveBeenCalledTimes(1);

    await act(async () => ownership.reject(failure));

    await waitFor(() => expect(updatePost).toHaveBeenCalledTimes(2));
    expect(vi.mocked(updatePost).mock.lastCall?.[2]).toMatchObject({
      attachment_ids: [saved.attachments[0].asset_id],
      default_text: "Latest composition",
    });
    expect(await screen.findByText(/Saved to your workspace at/)).toBeVisible();
    expect(screen.queryByText("An error has occurred.")).not.toBeInTheDocument();
  });

  it("shows a failed ownership write and saves the attachment on an explicit retry", async () => {
    vi.mocked(updatePost)
      .mockReturnValueOnce(
        Effect.fail(
          new ApiError(new Response(null, { status: 503 }), {
            error: {
              code: "dependency_unavailable",
              details: [],
              message: "database unavailable",
              request_id: "req_test",
              retryable: true,
            },
          }),
        ),
      )
      .mockReturnValue(Effect.succeed(hydratedPost));
    renderComposer({
      brandProfiles: composerProfiles,
      initialPostId: hydratedPost.id,
      post: hydratedPost,
    });
    await waitFor(() => expect(composerTextarea()).toHaveValue(hydratedPost.default_text));
    fireEvent.change(screen.getByLabelText("Add Media"), {
      target: { files: [new File(["bytes"], "clip.mp4", { type: "video/mp4" })] },
    });
    const upload = vi.mocked(createAssetUpload).mock.calls[0][0];
    await act(async () => {
      await upload.onSessionStart?.("ownership-asset");
    });

    expect(await screen.findByText("An error has occurred.")).toBeVisible();
    expect(updatePost).toHaveBeenCalledTimes(1);
    fireEvent.change(composerTextarea(), { target: { value: "Keep this attachment" } });
    expect(updatePost).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(updatePost).toHaveBeenCalledTimes(2));
    expect(vi.mocked(updatePost).mock.lastCall?.[2]).toMatchObject({
      attachment_ids: ["ownership-asset"],
      default_text: "Keep this attachment",
    });
    await waitFor(() =>
      expect(screen.queryByText("An error has occurred.")).not.toBeInTheDocument(),
    );
  });
});

describe("Composer media deletion", () => {
  it("deletes an unused removed asset after the draft save succeeds", async () => {
    const serverAttachment = contractSuccessBody<Post>("getPost").attachments[0];
    const post: Post = { ...hydratedPost, attachments: [serverAttachment] };
    apiControl.updatePostImplementation = () =>
      Effect.succeed({ ...post, attachments: [], revision: 2 });
    renderComposer({ brandProfiles: composerProfiles, initialPostId: post.id, post });
    await waitFor(() => expect(composerTextarea()).toHaveValue(post.default_text));

    fireEvent.click(screen.getByRole("button", { name: /Remove attachment 1/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(apiControl.deleteAssetCalls).toHaveLength(1));
    expect(apiControl.deleteAssetCalls[0]?.[1]).toBe(serverAttachment.asset_id);
  });

  it("does not delete a removed asset that the saved post still attaches", async () => {
    const serverAttachment = contractSuccessBody<Post>("getPost").attachments[0];
    const post: Post = { ...hydratedPost, attachments: [serverAttachment] };
    apiControl.updatePostImplementation = () => Effect.succeed({ ...post, revision: 2 });
    renderComposer({ brandProfiles: composerProfiles, initialPostId: post.id, post });
    await waitFor(() => expect(composerTextarea()).toHaveValue(post.default_text));

    fireEvent.click(screen.getByRole("button", { name: /Remove attachment 1/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(updatePost).toHaveBeenCalledTimes(1));
    await screen.findByText(/Saved to your workspace at/);
    expect(apiControl.deleteAssetCalls).toHaveLength(0);
  });
});

describe("Composer server validation", () => {
  it("shows the 10000-character limit and does not send an over-limit draft", async () => {
    renderComposer({
      brandProfiles: composerProfiles,
      initialPostId: hydratedPost.id,
      post: hydratedPost,
    });
    await waitFor(() => expect(composerTextarea()).toHaveValue(hydratedPost.default_text));

    fireEvent.change(composerTextarea(), { target: { value: "x".repeat(10_001) } });
    expect(screen.getAllByText("10001/10000 characters").at(-1)).toHaveClass("text-red");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Post text exceeds the 10000-character limit.")).toBeVisible();
    expect(updatePost).not.toHaveBeenCalled();
  });

  it("saves a draft at exactly 10000 characters", async () => {
    renderComposer({
      brandProfiles: composerProfiles,
      initialPostId: hydratedPost.id,
      post: hydratedPost,
    });
    await waitFor(() => expect(composerTextarea()).toHaveValue(hydratedPost.default_text));
    fireEvent.change(composerTextarea(), { target: { value: "x".repeat(10_000) } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(updatePost).toHaveBeenCalledTimes(1));
    expect(vi.mocked(updatePost).mock.lastCall?.[2].default_text).toHaveLength(10_000);
    expect(screen.queryByText("Post text exceeds the 10000-character limit.")).toBeNull();
  });

  it("shows a server length validation message instead of the generic error", async () => {
    apiControl.updatePostImplementation = () =>
      Effect.fail(apiFailure(422, "validation_error", "default_text is too long."));
    renderComposer({
      brandProfiles: composerProfiles,
      initialPostId: hydratedPost.id,
      post: hydratedPost,
    });
    await waitFor(() => expect(composerTextarea()).toHaveValue(hydratedPost.default_text));
    fireEvent.change(composerTextarea(), { target: { value: "x".repeat(10_000) } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("default_text is too long.")).toBeVisible();
    expect(screen.queryByText("An error has occurred.")).not.toBeInTheDocument();
    expect(updatePost).toHaveBeenCalledTimes(1);
  });
});

describe("Composer schedule validation", () => {
  it("blocks a past schedule inline before any request", async () => {
    const account = { ...instagramAccount, brand_profile_id: "profile-a" };
    renderComposer({
      accounts: [account],
      brandProfiles: composerProfiles,
      initialDate: "2020-01-01T00:00:00.000Z",
      initialPostId: hydratedPost.id,
      post: hydratedPost,
    });
    await waitFor(() => expect(composerTextarea()).toHaveValue(hydratedPost.default_text));

    fireEvent.click(screen.getByRole("button", { name: "Schedule Post" }));

    expect(
      await screen.findByText("Choose a future date and time to schedule this post."),
    ).toBeVisible();
    expect(updatePost).not.toHaveBeenCalled();
    expect(schedulePost).not.toHaveBeenCalled();
  });
});

describe("Composer revision conflicts", () => {
  it("does not silently rebase onto a background post refresh", async () => {
    apiControl.updatePostImplementation = () =>
      Effect.fail(
        apiFailure(409, "post_revision_conflict", "The post changed since you opened it."),
      );
    const { queryClient } = renderComposer({
      brandProfiles: composerProfiles,
      initialPostId: hydratedPost.id,
      post: hydratedPost,
    });
    await waitFor(() => expect(composerTextarea()).toHaveValue(hydratedPost.default_text));
    act(() => {
      queryClient.setQueryData(queryKeys.post(hydratedPost.id), {
        ...hydratedPost,
        default_text: "Externally changed copy",
        revision: 2,
      });
    });
    fireEvent.change(composerTextarea(), { target: { value: "My opened-revision edit" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(updatePost).toHaveBeenCalledTimes(1));
    expect(vi.mocked(updatePost).mock.lastCall?.[2].expected_revision).toBe(1);
  });

  it("sends the opened revision, offers reload, and saves sequentially after rebasing", async () => {
    const conflict = apiFailure(
      409,
      "post_revision_conflict",
      "The post changed since you opened it.",
    );
    const latest: Post = {
      ...hydratedPost,
      default_text: "Latest server copy",
      revision: 2,
      updated_at: "2026-10-01T10:05:00.000Z",
    };
    let savedRevision = 2;
    let updateCalls = 0;
    apiControl.updatePostImplementation = () => {
      updateCalls += 1;
      return updateCalls === 1
        ? Effect.fail(conflict)
        : Effect.succeed({ ...latest, revision: ++savedRevision });
    };
    renderComposer({
      brandProfiles: composerProfiles,
      initialPostId: hydratedPost.id,
      post: hydratedPost,
    });
    await waitFor(() => expect(composerTextarea()).toHaveValue(hydratedPost.default_text));
    fireEvent.change(composerTextarea(), { target: { value: "My local edit" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("This post changed since you opened it.")).toBeVisible();
    expect(vi.mocked(updatePost).mock.lastCall?.[2].expected_revision).toBe(hydratedPost.revision);
    expect(screen.queryByText("Draft saved")).not.toBeInTheDocument();

    expect(screen.getByRole("button", { name: "Keep editing" })).toBeVisible();
    expect(composerTextarea()).toHaveValue("My local edit");

    apiControl.getPostImplementation = () => Effect.succeed(latest);
    fireEvent.click(screen.getByRole("button", { name: "Reload latest and discard edits" }));
    await waitFor(() => expect(composerTextarea()).toHaveValue("Latest server copy"));
    expect(screen.queryByText("This post changed since you opened it.")).not.toBeInTheDocument();

    fireEvent.change(composerTextarea(), { target: { value: "Rebased edit" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(updatePost).toHaveBeenCalledTimes(2));
    expect(vi.mocked(updatePost).mock.lastCall?.[2]).toMatchObject({
      default_text: "Rebased edit",
      expected_revision: 2,
    });

    await waitFor(() => expect(screen.getByRole("button", { name: "Save" })).toBeEnabled());
    fireEvent.change(composerTextarea(), { target: { value: "Second rebased edit" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(updatePost).toHaveBeenCalledTimes(3));
    expect(vi.mocked(updatePost).mock.lastCall?.[2]).toMatchObject({
      default_text: "Second rebased edit",
      expected_revision: 3,
    });
  });

  it("restores server attachments and draft publishing state when discarding edits", async () => {
    const serverAttachment = contractSuccessBody<Post>("getPost").attachments[0];
    const post: Post = { ...hydratedPost, attachments: [serverAttachment] };
    const latest: Post = {
      ...post,
      default_text: "Latest server copy",
      revision: 2,
      updated_at: "2026-10-01T10:05:00.000Z",
    };
    let updateCalls = 0;
    apiControl.updatePostImplementation = () => {
      updateCalls += 1;
      return updateCalls === 1
        ? Effect.fail(
            apiFailure(409, "post_revision_conflict", "The post changed since you opened it."),
          )
        : Effect.succeed({ ...latest, revision: 3 });
    };
    renderComposer({
      brandProfiles: composerProfiles,
      initialPostId: post.id,
      post,
    });
    await waitFor(() => expect(composerTextarea()).toHaveValue(post.default_text));
    expect(screen.getByText("Attached Media (1)")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: /Remove attachment 1/ }));
    expect(screen.getByText("Attached Media (0)")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("This post changed since you opened it.")).toBeVisible();
    fireEvent.click(screen.getByRole("radio", { name: "Schedule" }));
    expect(screen.getByRole("button", { name: "Schedule Post" })).toBeVisible();

    apiControl.getPostImplementation = () => Effect.succeed(latest);
    fireEvent.click(screen.getByRole("button", { name: "Reload latest and discard edits" }));
    await waitFor(() => expect(composerTextarea()).toHaveValue("Latest server copy"));

    expect(screen.getByText("Attached Media (1)")).toBeVisible();
    expect(screen.getByRole("button", { name: "Save" })).toBeVisible();
    fireEvent.change(composerTextarea(), { target: { value: "Rebased edit" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(updatePost).toHaveBeenCalledTimes(2));
    expect(vi.mocked(updatePost).mock.lastCall?.[2]).toMatchObject({
      attachment_ids: [serverAttachment.asset_id],
      default_text: "Rebased edit",
      expected_revision: 2,
    });
  });
});

describe("Composer channel captions", () => {
  it("groups channels of one provider behind a single provider tab", async () => {
    const second: PlatformAccount = {
      ...instagramAccount,
      id: "00000000-0000-4000-8000-000000000f02",
      platform_user_id: "beta-instagram",
      display_name: "Beta Instagram",
    };
    renderComposer({
      brandProfiles: [composerProfiles[1]],
      accounts: [instagramAccount, second],
      capabilities: [platformCapability("instagram", 12)],
    });

    await openChannelTab("Instagram");
    expect(screen.getAllByRole("tab", { name: /^Instagram/ })).toHaveLength(1);
    expect(screen.getByRole("textbox", { name: "Custom Text for Alpha Instagram" })).toBeVisible();
    expect(screen.queryByRole("textbox", { name: "Custom Text for Beta Instagram" })).toBeNull();

    await openChannelTab("Beta Instagram");
    expect(screen.getByRole("textbox", { name: "Custom Text for Beta Instagram" })).toBeVisible();
    expect(screen.queryByRole("textbox", { name: "Custom Text for Alpha Instagram" })).toBeNull();
  });

  it("keeps blank channel edits independent and restores live inheritance on reset", async () => {
    renderComposer({
      brandProfiles: [composerProfiles[1]],
      accounts: [instagramAccount],
      capabilities: [platformCapability("instagram", 12)],
    });
    const channelCaption = await screen.findByLabelText("Custom Text for Alpha Instagram");
    const sharedCaption = composerTextarea();
    await waitFor(() => expect(sharedCaption).toBeEnabled());

    fireEvent.change(sharedCaption, { target: { value: "Shared" } });
    expect(channelCaption).toHaveValue("Shared");
    fireEvent.change(channelCaption, { target: { value: "" } });
    fireEvent.change(sharedCaption, { target: { value: "Changed" } });
    expect(channelCaption).toHaveValue("");
    expect(sharedCaption).toHaveValue("Changed");

    await openChannelTab("Alpha Instagram");
    fireEvent.click(screen.getByRole("button", { name: "Remove Custom Override" }));
    expect(channelCaption).toHaveValue("Changed");
    fireEvent.change(sharedCaption, { target: { value: "Next" } });
    expect(channelCaption).toHaveValue("Next");
  });
});

describe("Composer caption bound", () => {
  it("keeps an over-limit shared caption visible instead of truncating it", async () => {
    renderComposer({
      accounts: [instagramAccount],
      capabilities: [platformCapability("instagram", 12)],
      brandProfiles: composerProfiles,
      collectionProfileId: null,
    });
    const textarea = composerTextarea();
    await waitFor(() => expect(textarea).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "switch-profile" }));
    await waitFor(() => expect(textarea).toBeEnabled());

    await screen.findByLabelText("Custom Text for Alpha Instagram");

    fireEvent.change(textarea, { target: { value: "x".repeat(20) } });
    expect(textarea).toHaveValue("x".repeat(20));
    expect(screen.getAllByText("20/12 characters").at(-1)).toHaveClass("text-red");
  });

  it("leaves the caption unbounded when the platform publishes no limit", async () => {
    renderComposer({
      accounts: [instagramAccount],
      capabilities: [platformCapability("instagram", null)],
      brandProfiles: composerProfiles,
      collectionProfileId: null,
    });
    const textarea = composerTextarea();
    await waitFor(() => expect(textarea).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "switch-profile" }));
    await waitFor(() => expect(textarea).toBeEnabled());

    fireEvent.change(textarea, { target: { value: "x".repeat(20) } });
    expect(textarea).toHaveValue("x".repeat(20));
  });
});

describe("Composer leave guard", () => {
  it("asks before leaving unsaved work that recovery cannot restore", async () => {
    renderComposer();

    const textarea = composerTextarea();
    await waitFor(() => expect(textarea).toBeEnabled());
    fireEvent.change(textarea, { target: { value: "Unsaved without functional storage" } });
    fireEvent.click(screen.getByRole("radio", { name: "Queue" }));
    fireEvent.click(screen.getByRole("button", { name: "Manage Queues" }));

    expect(await screen.findByRole("alertdialog")).toBeInTheDocument();
    expect(screen.getByText("Save this Post before leaving?")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Keep editing" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(screen.getByLabelText("Router path")).toHaveTextContent("/");

    fireEvent.click(screen.getByRole("button", { name: "Manage Queues" }));
    fireEvent.click(await screen.findByRole("button", { name: "Discard and continue" }));
    await waitFor(() => expect(screen.getByLabelText("Router path")).toHaveTextContent("/queues"));
  });

  it("keeps the composer open when the draft cannot be saved", async () => {
    renderComposer();

    const textarea = composerTextarea();
    await waitFor(() => expect(textarea).toBeEnabled());
    fireEvent.change(textarea, { target: { value: "draft" } });
    fireEvent.change(textarea, { target: { value: "" } });
    fireEvent.click(screen.getByRole("radio", { name: "Queue" }));
    fireEvent.click(screen.getByRole("button", { name: "Manage Queues" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save draft and continue" }));

    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(screen.getByLabelText("Router path")).toHaveTextContent("/");
    expect(
      await screen.findByText("Post must contain text content or at least one media item."),
    ).toBeInTheDocument();
  });

  it("leaves directly when functional recovery can restore the composition", async () => {
    writeCookieConsent({ functional: true });
    renderComposer();

    const textarea = composerTextarea();
    await waitFor(() => expect(textarea).toBeEnabled());
    fireEvent.change(textarea, { target: { value: "Recoverable draft" } });
    fireEvent.click(screen.getByRole("radio", { name: "Queue" }));
    fireEvent.click(screen.getByRole("button", { name: "Manage Queues" }));

    await waitFor(() => expect(screen.getByLabelText("Router path")).toHaveTextContent("/queues"));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });
});

describe("Composer schedule restoration", () => {
  it("keeps an untouched scheduled instant when the publishing timezone changes", async () => {
    const { queryClient } = renderComposer({
      brandProfiles: composerProfiles,
      initialPostId: hydratedPost.id,
      preferences: {
        timezone: "UTC",
        signature_templates: [],
        email_available: false,
        notifications: {
          channels: { email: { enabled: false, recipients: [] } },
          events: { channel_disconnected: false, publication_failed: false },
        },
        updated_at: "2026-01-01T00:00:00.000Z",
      },
      post: {
        ...hydratedPost,
        distributions: [
          {
            id: "midnight-distribution",
            brand_profile_id: hydratedPost.brand_profile_id,
            org_id: hydratedPost.org_id,
            post_id: hydratedPost.id,
            platform_account_id: null,
            platform: "threads",
            status: "scheduled",
            scheduled_at: "2028-02-29T00:00:00.000Z",
            published_at: null,
            platform_post_id: null,
            platform_url: null,
            publication: null,
            title_override: null,
            description_override: null,
            hashtags: [],
            attempt_count: 0,
            last_attempt_at: null,
            next_attempt_at: null,
            failure: null,
            created_at: hydratedPost.created_at,
            updated_at: hydratedPost.updated_at,
          },
        ],
      },
    });
    await waitFor(() => expect(composerTextarea()).toHaveValue(hydratedPost.default_text));
    expect(screen.getByRole("radio", { name: "Schedule" })).toBeChecked();
    expect(screen.getByRole("spinbutton", { name: /hour/i })).toHaveAttribute("aria-valuenow", "0");
    expect(screen.getByRole("spinbutton", { name: /minute/i })).toHaveAttribute(
      "aria-valuenow",
      "0",
    );
    for (const [timezone, hour] of [
      ["Asia/Tokyo", "9"],
      ["UTC", "0"],
    ] as const) {
      act(() => {
        queryClient.setQueryData<PublishingPreferences>(
          queryKeys.publishingPreferences(),
          (current) => current && { ...current, timezone },
        );
      });
      await waitFor(() =>
        expect(screen.getByRole("spinbutton", { name: /hour/i })).toHaveAttribute(
          "aria-valuenow",
          hour,
        ),
      );
    }
  });

  it("keeps the daytime suggestion for a new calendar-day composition", async () => {
    renderComposer({
      brandProfiles: composerProfiles,
      initialDate: new Date(2028, 1, 29, 0, 0),
    });
    await waitFor(() => expect(composerTextarea()).toBeEnabled());
    expect(screen.getByRole("radio", { name: "Schedule" })).toBeChecked();
    expect(screen.getByRole("spinbutton", { name: /hour/i })).toHaveAttribute(
      "aria-valuenow",
      "10",
    );
    expect(screen.getByRole("spinbutton", { name: /minute/i })).toHaveAttribute(
      "aria-valuenow",
      "0",
    );
  });
});

describe("Composer provider publication choices", () => {
  it("keeps unanswered YouTube visibility out of saved drafts and blocks delivery", async () => {
    const account = { ...instagramAccount, platform: "youtube" as const };
    const post: Post = {
      ...hydratedPost,
      brand_profile_id: account.brand_profile_id,
      targets: [
        {
          platform_account_id: account.id,
          attachment_ids: null,
          title_override: "Audience answered, visibility unanswered",
          description_override: null,
          hashtags: [],
          provider_options: { youtube: { made_for_kids: false } },
          signature: null,
        },
      ],
    };
    vi.mocked(updatePost).mockReturnValue(Effect.succeed(post));
    renderComposer({
      accounts: [account],
      capabilities: [platformCapability("youtube", null)],
      brandProfiles: composerProfiles,
      initialPostId: post.id,
      post,
    });
    await waitFor(() => expect(composerTextarea()).toHaveValue(post.default_text));
    await openChannelTab(instagramAccount.display_name ?? "");
    expect(screen.getByRole("combobox", { name: "Visibility" })).toHaveTextContent(
      "Choose visibility",
    );
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(updatePost).toHaveBeenCalled());
    expect(vi.mocked(updatePost).mock.lastCall?.[2].targets?.[0]?.provider_options).toEqual({
      youtube: { made_for_kids: false },
    });
    fireEvent.click(screen.getByRole("radio", { name: "Now" }));
    expect(screen.getByRole("button", { name: "Publish Now" })).toBeDisabled();
  });

  it("restores YouTube visibility and audience from the saved target", async () => {
    const account = {
      ...instagramAccount,
      platform: "youtube" as const,
      display_name: "Video destination",
    };
    renderComposer({
      accounts: [account],
      brandProfiles: composerProfiles,
      initialPostId: hydratedPost.id,
      post: {
        ...hydratedPost,
        brand_profile_id: account.brand_profile_id,
        targets: [
          {
            platform_account_id: account.id,
            attachment_ids: null,
            title_override: "A saved video",
            description_override: null,
            hashtags: [],
            provider_options: { youtube: { made_for_kids: true, privacy_status: "unlisted" } },
            signature: null,
          },
        ],
      },
    });
    await openChannelTab("Video destination");
    await waitFor(() =>
      expect(screen.getByRole("combobox", { name: "Visibility" })).toHaveTextContent("Unlisted"),
    );
    expect(screen.getByRole("combobox", { name: "Made for kids" })).toHaveTextContent("Yes");
  });

  it("preserves a saved signature snapshot when the default template changes", async () => {
    const account = {
      ...instagramAccount,
      platform: "youtube" as const,
      display_name: "Video destination",
    };
    const savedPost: Post = {
      ...hydratedPost,
      brand_profile_id: account.brand_profile_id,
      targets: [
        {
          platform_account_id: account.id,
          attachment_ids: null,
          title_override: "A saved video",
          description_override: null,
          hashtags: [],
          provider_options: { youtube: { made_for_kids: false, privacy_status: "public" } },
          signature: "Saved footer",
        },
      ],
    };
    vi.mocked(updatePost).mockReturnValue(Effect.succeed(savedPost));
    renderComposer({
      accounts: [account],
      brandProfiles: composerProfiles,
      capabilities: [platformCapability("youtube", 5000)],
      initialPostId: savedPost.id,
      post: savedPost,
      preferences: {
        email_available: false,
        notifications: {
          channels: { email: { enabled: false, recipients: [] } },
          events: { channel_disconnected: false, publication_failed: false },
        },
        signature_templates: [
          {
            body: "New template footer",
            id: "00000000-0000-4000-8000-000000000901",
            is_default: true,
            name: "Current default",
            position: 0,
          },
        ],
        timezone: "America/New_York",
        updated_at: "2026-01-01T00:00:00.000Z",
      },
    });
    await waitFor(() => expect(composerTextarea()).toHaveValue(savedPost.default_text));
    await openChannelTab("Video destination");
    expect(screen.getByText("Saved footer")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(updatePost).toHaveBeenCalled());
    expect(vi.mocked(updatePost).mock.lastCall?.[2].targets?.[0]?.signature).toBe("Saved footer");
  });

  it("keeps a saved signature snapshot when a caption override is edited", async () => {
    const account = {
      ...instagramAccount,
      platform: "youtube" as const,
      display_name: "Video destination",
    };
    const savedPost: Post = {
      ...hydratedPost,
      brand_profile_id: account.brand_profile_id,
      targets: [
        {
          platform_account_id: account.id,
          attachment_ids: null,
          title_override: "A saved video",
          description_override: null,
          hashtags: [],
          provider_options: { youtube: { made_for_kids: false, privacy_status: "public" } },
          signature: "Saved footer",
        },
      ],
    };
    vi.mocked(updatePost).mockReturnValue(Effect.succeed(savedPost));
    renderComposer({
      accounts: [account],
      brandProfiles: composerProfiles,
      capabilities: [platformCapability("youtube", 5000)],
      initialPostId: savedPost.id,
      post: savedPost,
      preferences: {
        email_available: false,
        notifications: {
          channels: { email: { enabled: false, recipients: [] } },
          events: { channel_disconnected: false, publication_failed: false },
        },
        signature_templates: [
          {
            body: "New template footer",
            id: "00000000-0000-4000-8000-000000000901",
            is_default: true,
            name: "Current default",
            position: 0,
          },
        ],
        timezone: "America/New_York",
        updated_at: "2026-01-01T00:00:00.000Z",
      },
    });
    await waitFor(() => expect(composerTextarea()).toHaveValue(savedPost.default_text));
    const channelCaption = await screen.findByLabelText("Custom Text for Video destination");

    fireEvent.change(channelCaption, { target: { value: "Edited per-channel caption" } });
    await openChannelTab("Video destination");
    expect(screen.getByText("Saved footer")).toBeVisible();
    expect(screen.queryByText("New template footer")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(updatePost).toHaveBeenCalled());
    const target = vi.mocked(updatePost).mock.lastCall?.[2].targets?.[0];
    expect(target?.description_override).toBe("Edited per-channel caption");
    expect(target?.signature).toBe("Saved footer");
  });

  it("requires TikTok interaction opt-in instead of granting it implicitly", async () => {
    const account = {
      ...instagramAccount,
      platform: "tiktok" as const,
      brand_profile_id: "profile-a",
    };
    renderComposer({
      accounts: [account],
      brandProfiles: composerProfiles,
      requirements: {
        platform: "tiktok",
        creator: { display_name: "Creator", username: "creator", avatar_url: null },
        comment_allowed: true,
        duet_allowed: false,
        stitch_allowed: true,
        max_video_duration_sec: 60,
        privacy_levels: ["SELF_ONLY"],
      },
    });
    await openChannelTab(instagramAccount.display_name ?? "");
    await waitFor(() => expect(screen.getByRole("switch", { name: "Comments" })).not.toBeChecked());
    expect(screen.getByRole("switch", { name: "Duet" })).not.toBeChecked();
    expect(screen.getByRole("switch", { name: "Duet" })).toBeDisabled();
    expect(screen.getByRole("switch", { name: "Stitch" })).not.toBeChecked();
  });

  it("does not offer invented TikTok privacy choices when creator information is unavailable", async () => {
    renderComposer({
      accounts: [{ ...instagramAccount, platform: "tiktok", brand_profile_id: "profile-a" }],
      brandProfiles: composerProfiles,
    });
    await openChannelTab(instagramAccount.display_name ?? "");
    expect(await screen.findByRole("combobox", { name: "Privacy Level" })).toBeDisabled();
  });

  it("preserves restricted TikTok interactions in drafts but disables them for delivery", async () => {
    const account = { ...instagramAccount, platform: "tiktok" as const };
    const savedPost = { ...hydratedPost, brand_profile_id: account.brand_profile_id };
    vi.mocked(updatePost).mockReturnValue(Effect.succeed(savedPost));
    vi.mocked(schedulePost).mockReturnValue(Effect.succeed(savedPost));
    renderComposer({
      accounts: [account],
      brandProfiles: composerProfiles,
      initialPostId: hydratedPost.id,
      requirements: {
        platform: "tiktok",
        creator: { display_name: "Creator", username: "creator", avatar_url: null },
        comment_allowed: false,
        duet_allowed: false,
        stitch_allowed: false,
        max_video_duration_sec: 60,
        privacy_levels: ["SELF_ONLY"],
      },
      post: {
        ...hydratedPost,
        brand_profile_id: account.brand_profile_id,
        targets: [
          {
            platform_account_id: account.id,
            attachment_ids: null,
            title_override: null,
            description_override: null,
            hashtags: [],
            provider_options: {
              tiktok: {
                privacy_level: "SELF_ONLY",
                allow_comment: true,
                allow_duet: true,
                allow_stitch: true,
                brand_content: false,
                brand_organic: false,
                is_ai_generated: false,
                music_usage_confirmed: true,
              },
            },
            signature: null,
          },
        ],
      },
    });
    await waitFor(() => expect(composerTextarea()).toHaveValue(hydratedPost.default_text));
    await openChannelTab(instagramAccount.display_name ?? "");
    for (const name of ["Comments", "Duet", "Stitch"]) {
      expect(screen.getByRole("switch", { name })).not.toBeChecked();
      expect(screen.getByRole("switch", { name })).toBeDisabled();
    }
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(updatePost).toHaveBeenCalled());
    expect(
      vi.mocked(updatePost).mock.lastCall?.[2].targets?.[0]?.provider_options?.tiktok,
    ).toMatchObject({
      allow_comment: true,
      allow_duet: true,
      allow_stitch: true,
    });
    fireEvent.click(screen.getByRole("radio", { name: "Now" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Publish Now" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Publish Now" }));
    await waitFor(() => expect(schedulePost).toHaveBeenCalled());
    expect(
      vi.mocked(schedulePost).mock.lastCall?.[2].targets?.[0]?.provider_options?.tiktok,
    ).toMatchObject({
      allow_comment: false,
      allow_duet: false,
      allow_stitch: false,
    });
  });
});
