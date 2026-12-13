// @vitest-environment jsdom

import { describe, expect, it } from "vite-plus/test";
import type { Post, UpdatePostInput } from "@/types";
import {
  submitProfileCopies,
  submitSinglePost,
  type SubmitEffects,
  type SubmitRequest,
} from "./composer-submit";
import { attachmentEntry, translate } from "./composer-test-fixtures";

const saved: Post = {
  analytics: null,
  distribution_analytics: [],
  queue_membership: null,
  id: "post",
  org_id: "org",
  brand_profile_id: "profile-a",
  title: "",
  default_text: "Caption",
  status: "draft",
  revision: 1,
  attachments: [],
  targets: [],
  distributions: [],
  created_at: "2027-01-01T00:00:00.000Z",
  updated_at: "2027-01-01T00:00:00.000Z",
};

function recorder() {
  const steps: string[] = [];
  const unexpected = () => Promise.reject(new Error("unexpected mutation"));
  const effects: SubmitEffects = {
    t: translate,
    copiesRef: { current: new Map() },
    batchAbortRef: { current: null },
    create: () => {
      steps.push("create");
      return Promise.resolve(saved);
    },
    update: unexpected,
    schedule: ({ input }) => {
      steps.push(`schedule ${input.queue_id ?? input.scheduled_at}`);
      return Promise.resolve(saved);
    },
    setProgress: () => steps.push("progress"),
    setErrorMessage: () => steps.push("error"),
    isStale: () => false,
    markDirty: () => steps.push("dirty"),
    clearRecovery: () => steps.push("clear recovery"),
    markClean: () => steps.push("clean"),
    syncSavedPostRevision: () => steps.push("sync revision"),
    adoptSavedPost: (post) => steps.push(`adopt ${post.id}`),
    releaseComposition: () => steps.push("release"),
    refreshWorkspace: () => {
      steps.push("refresh");
      return Promise.resolve();
    },
    onPostSuccess: () => steps.push("success"),
  };
  return { steps, effects };
}

const request: SubmitRequest = {
  type: "draft",
  brandProfileId: "profile-a",
  selectedProfileIds: ["profile-a"],
  profileIdByChannelId: new Map(),
  attachments: [attachmentEntry("a")],
  files: new Map(),
  sharedContent: "Caption",
  postId: null,
  expectedRevision: null,
  workspaceId: null,
  queueId: "queue",
  scheduledAt: () => "2027-01-02T09:00:00.000Z",
  buildTargets: () => [],
};

describe("single Post submission", () => {
  it("keeps the composition open after saving a draft", async () => {
    const { steps, effects } = recorder();
    await expect(submitSinglePost(request, effects)).resolves.toBe(true);
    expect(steps).toEqual(["create", "adopt post", "clear recovery", "refresh"]);
  });

  it("sends the current revision when saving an existing draft", async () => {
    const { steps, effects } = recorder();
    const updates: { id: string; input: UpdatePostInput }[] = [];
    effects.update = (variables) => {
      updates.push(variables);
      steps.push("update");
      return Promise.resolve(saved);
    };
    await submitSinglePost({ ...request, postId: "post", expectedRevision: 7 }, effects);
    expect(updates[0]?.input.expected_revision).toBe(7);
    expect(steps).toEqual(["update", "adopt post", "clear recovery", "refresh"]);
  });

  it.each([
    ["schedule", "2027-01-02T09:00:00.000Z"],
    ["queue", "queue"],
    ["now", "null"],
  ] as const)("releases the composition after a %s submission", async (type, when) => {
    const { steps, effects } = recorder();
    await submitSinglePost({ ...request, type }, effects);
    expect(steps).toEqual([
      "create",
      "adopt post",
      `schedule ${when}`,
      "clear recovery",
      "release",
      "refresh",
      "success",
    ]);
  });
});

describe("multi-profile draft submission", () => {
  it("adopts the source post revision after saving every profile copy", async () => {
    const { effects } = recorder();
    const adopted: Pick<Post, "id" | "revision" | "updated_at">[] = [];
    const synced: Pick<Post, "id" | "revision" | "updated_at">[] = [];
    effects.update = () =>
      Promise.resolve({
        ...saved,
        revision: 2,
        updated_at: "2027-01-01T00:05:00.000Z",
      });
    effects.create = (input) => {
      const brandProfileId = "brand_profile_id" in input ? input.brand_profile_id : "profile-b";
      return Promise.resolve({
        ...saved,
        brand_profile_id: brandProfileId,
        id: `post-${brandProfileId}`,
      });
    };
    effects.syncSavedPostRevision = (post) => {
      synced.push(post);
    };
    effects.adoptSavedPost = (post) => {
      adopted.push(post);
    };

    await expect(
      submitProfileCopies(
        {
          ...request,
          attachments: [],
          expectedRevision: 1,
          postId: "post",
          selectedProfileIds: ["profile-a", "profile-b"],
        },
        effects,
        "draft",
      ),
    ).resolves.toBe(true);

    const sourceRevision = { id: "post", revision: 2, updated_at: "2027-01-01T00:05:00.000Z" };
    expect(synced).toEqual([sourceRevision]);
    expect(adopted).toEqual([{ ...sourceRevision, attachments: [] }]);
  });

  it("syncs the source post revision when another profile copy fails", async () => {
    const { effects } = recorder();
    const synced: Pick<Post, "id" | "revision" | "updated_at">[] = [];
    effects.update = () =>
      Promise.resolve({
        ...saved,
        revision: 2,
        updated_at: "2027-01-01T00:05:00.000Z",
      });
    effects.create = () => Promise.reject(new Error("copy failed"));
    effects.syncSavedPostRevision = (post) => {
      synced.push(post);
    };

    await expect(
      submitProfileCopies(
        {
          ...request,
          attachments: [],
          expectedRevision: 1,
          postId: "post",
          selectedProfileIds: ["profile-a", "profile-b"],
        },
        effects,
        "draft",
      ),
    ).resolves.toBe(false);

    expect(synced).toEqual([{ id: "post", revision: 2, updated_at: "2027-01-01T00:05:00.000Z" }]);
  });
});
