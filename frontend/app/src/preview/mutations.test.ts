// @vitest-environment jsdom
import type { Post } from "@medias/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vite-plus/test";
import { setupServer } from "msw/node";
import type { CalendarEvent, Distribution } from "@/types";
import { createPreviewHandlers } from "./handlers";

const origin = location.origin;
const server = setupServer(...createPreviewHandlers());
beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
beforeEach(() => server.resetHandlers(...createPreviewHandlers()));
afterAll(() => server.close());

async function read<T>(path: string): Promise<T> {
  const response = await fetch(`${origin}/api/v1${path}`);
  return (await response.json()) as T;
}

async function allPosts(query = ""): Promise<Post[]> {
  const posts: Post[] = [];
  for (let offset = 0; offset < 10_000; offset += 60) {
    const page = await read<{ posts: Post[]; has_more: boolean }>(
      `/posts?limit=60&offset=${offset}${query}`,
    );
    posts.push(...page.posts);
    if (!page.has_more) return posts;
  }
  throw new Error("Preview pagination never reached the end of the seeded Posts");
}

async function distributionWhere(matches: (distribution: Distribution) => boolean) {
  const distribution = (await allPosts()).flatMap((post) => post.distributions).find(matches);
  if (!distribution) throw new Error("The seed has no such Distribution");
  return distribution;
}

async function statusEverywhere(distribution: Distribution) {
  const post = await read<Post>(`/posts/${distribution.post_id}`);
  const range = "start=2000-01-01T00:00:00Z&end=2100-01-01T00:00:00Z";
  const { events } = await read<{ events: CalendarEvent[] }>(`/calendar?${range}`);
  return {
    post: post.distributions.find((item) => item.id === distribution.id)?.status,
    calendar: events.find((event) => event.id === distribution.id)?.status,
  };
}

function send(method: string, path: string, body?: object) {
  return fetch(`${origin}/api/v1${path}`, {
    method,
    headers: {
      "Idempotency-Key": crypto.randomUUID(),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}

describe("preview publishing mutations", () => {
  it("cancels a scheduled Distribution wherever it is listed", async () => {
    const scheduled = await distributionWhere((item) => item.status === "scheduled");
    expect((await send("DELETE", `/distributions/${scheduled.id}`)).status).toBe(204);
    const after = await statusEverywhere(scheduled);
    expect(after.post).toBe("cancelled");
    expect([undefined, "cancelled"]).toContain(after.calendar);
    expect((await send("DELETE", `/distributions/${scheduled.id}`)).status).toBe(409);
  });

  it("queues a retryable failure again and refuses a settled one", async () => {
    const failed = await distributionWhere(
      (item) => item.status === "failed" && item.failure?.retryable === true,
    );
    const response = await send("POST", `/distributions/${failed.id}/retry`);
    expect(response.status).toBe(202);
    expect((await statusEverywhere(failed)).post).toBe("queued");
    const published = await distributionWhere((item) => item.status === "published");
    expect((await send("POST", `/distributions/${published.id}/retry`)).status).toBe(409);
  });

  it("moves a scheduled time, but not for a queued Post", async () => {
    const queued = new Set(
      (await allPosts()).filter((post) => post.queue_membership).map((post) => post.id),
    );
    const scheduled = await distributionWhere(
      (item) => item.status === "scheduled" && !queued.has(item.post_id),
    );
    const scheduledAt = "2031-05-04T10:00:00.000Z";
    const response = await send("PATCH", `/distributions/${scheduled.id}`, {
      scheduled_at: scheduledAt,
    });
    expect(response.status).toBe(200);
    const post = await read<Post>(`/posts/${scheduled.post_id}`);
    expect(post.distributions.find((item) => item.id === scheduled.id)?.scheduled_at).toBe(
      scheduledAt,
    );
    const inQueue = await distributionWhere(
      (item) => item.status === "scheduled" && queued.has(item.post_id),
    );
    const refused = await send("PATCH", `/distributions/${inQueue.id}`, {
      scheduled_at: scheduledAt,
    });
    expect(refused.status).toBe(409);
  });

  it("lists only a queue's own Posts and releases one on removal", async () => {
    const member = (await allPosts()).find(
      (post) =>
        post.queue_membership && post.distributions.every((item) => item.status === "scheduled"),
    );
    const queueId = member?.queue_membership?.queue_id;
    if (!member || !queueId) throw new Error("The seed has no pending queued Post");
    const before = await allPosts(`&queue_id=${queueId}`);
    expect(before.map((post) => post.id)).toContain(member.id);
    expect(before.every((post) => post.queue_membership?.queue_id === queueId)).toBe(true);
    const response = await send("DELETE", `/queues/${queueId}/posts/${member.id}`, {
      brand_profile_id: member.brand_profile_id,
    });
    expect(response.status).toBe(200);
    expect((await allPosts(`&queue_id=${queueId}`)).map((post) => post.id)).not.toContain(
      member.id,
    );
    const released = await read<Post>(`/posts/${member.id}`);
    expect(released.queue_membership).toBeNull();
    expect(released.distributions.every((item) => item.status === "cancelled")).toBe(true);
  });

  it("reserves the next free future slot when a Post is queued", async () => {
    const member = (await allPosts()).find((post) => post.queue_membership);
    const queueId = member?.queue_membership?.queue_id;
    if (!member || !queueId) throw new Error("The seed has no queued Post");
    const before = await allPosts(`&queue_id=${queueId}`);
    const accountId = member.distributions[0]?.platform_account_id;
    const created = await send("POST", "/posts", {
      brand_profile_id: member.brand_profile_id,
      default_text: "Queued in the preview",
    });
    const { post } = (await created.json()) as { post?: Post } & Post;
    const id = post?.id ?? (await allPosts())[0]?.id;

    const response = await send("POST", `/posts/${id}/schedule`, {
      brand_profile_id: member.brand_profile_id,
      queue_id: queueId,
      targets: [{ platform_account_id: accountId }],
    });
    expect(response.ok).toBe(true);
    const after = await allPosts(`&queue_id=${queueId}`);
    const added = after.find((entry) => entry.id === id);
    const assigned = added?.queue_membership?.assigned_at ?? "";

    expect(after).toHaveLength(before.length + 1);
    expect(Date.parse(assigned)).toBeGreaterThan(Date.now());
    expect(before.map((entry) => entry.queue_membership?.assigned_at)).not.toContain(assigned);
    expect(added?.distributions).toEqual([
      expect.objectContaining({ status: "scheduled", scheduled_at: assigned }),
    ]);
  });

  it("refuses duplicate weekly slots like the API", async () => {
    const slot = { weekday: 1, time: "09:00" };
    const { items } = await read<{ items: { brand_profile_id: string }[] }>("/queues");
    const response = await send("POST", "/queues", {
      brand_profile_id: items[0]?.brand_profile_id,
      name: "Twice",
      timezone: "Europe/Berlin",
      slots: [slot, slot],
    });
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ error: { message: "Slots must be unique." } });
    expect((await read<{ items: unknown[] }>("/queues")).items).toHaveLength(items.length);
  });

  it("renames the Workspace the installation settings are showing", async () => {
    const { workspaces } = await read<{ workspaces: { id: string }[] }>("/workspaces");
    const [first] = workspaces;
    const current = async () =>
      (await read<{ workspace: { id: string; name: string } }>("/installation")).workspace;
    expect((await current()).id).toBe(first?.id);
    const response = await send("PATCH", `/workspaces/${first?.id}`, { name: "Renamed Studio" });
    expect(response.ok).toBe(true);
    expect((await current()).name).toBe("Renamed Studio");
  });
});
