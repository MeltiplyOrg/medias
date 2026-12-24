import { fromDate, toCalendarDate } from "@internationalized/date";
import { Schema } from "effect";
import { queueDayCells, queueSlotInstants } from "../components/queues/queue-slot-instants";
import {
  previewObjectSchema,
  type PreviewObject,
  type PreviewOperation,
  type PreviewResponse,
  type PreviewValue,
} from "./contract-types";

type Collections = readonly { items: PreviewObject[] }[];
type Parameters = Readonly<Record<string, string | readonly string[] | undefined>>;

const isObject: (value: PreviewValue | undefined) => value is PreviewObject =
  Schema.is(previewObjectSchema);
const unstarted = new Set<PreviewValue | undefined>(["scheduled", "queued"]);
const inFlight = new Set<PreviewValue | undefined>([
  "processing",
  "awaiting_provider",
  "needs_reconciliation",
  "cancel_requested",
]);

function distributionsOf(item: PreviewObject): PreviewObject[] {
  return Array.isArray(item.distributions) ? item.distributions.filter(isObject) : [];
}

function copiesOf(collections: Collections, id: PreviewValue | undefined): PreviewObject[] {
  return collections
    .flatMap(({ items }) => items.flatMap((item) => [item, ...distributionsOf(item)]))
    .filter((item) => item.id === id);
}

function postOf(collections: Collections, id: PreviewValue | undefined): PreviewObject | undefined {
  return collections
    .flatMap(({ items }) => items)
    .find((item) => item.id === id && "distributions" in item);
}

function change(copies: PreviewObject[], patch: PreviewObject) {
  for (const copy of copies) {
    for (const [key, value] of Object.entries(patch))
      if (Object.hasOwn(copy, key)) copy[key] = value;
    if ("updated_at" in copy) copy.updated_at = new Date().toISOString();
  }
}

export function inQueue(item: PreviewObject, query: URLSearchParams): boolean {
  const queueId = query.get("queue_id");
  if (!queueId) return true;
  const membership = item.queue_membership;
  if (!isObject(membership) || membership.queue_id !== queueId) return false;
  const from = query.get("queue_assigned_from");
  const before = query.get("queue_assigned_before");
  if (!from || !before) return true;
  const assigned = Date.parse(String(membership.assigned_at));
  return assigned >= Date.parse(from) && assigned < Date.parse(before);
}

function releaseFromQueue(
  collections: Collections,
  params: Parameters,
  input: PreviewObject,
): PreviewResponse {
  const post = postOf(collections, String(params.post_id));
  const membership = post?.queue_membership;
  if (
    !post ||
    !isObject(membership) ||
    membership.queue_id !== params.queue_id ||
    post.brand_profile_id !== input.brand_profile_id
  )
    return { status: 404 };
  const distributions = distributionsOf(post);
  const claimed = distributions.some(
    (item) => item.status !== "cancelled" && !unstarted.has(item.status),
  );
  if (claimed) return { status: 409 };
  for (const distribution of distributions)
    change(copiesOf(collections, distribution.id), { status: "cancelled" });
  post.queue_membership = null;
  return { status: 200, body: post };
}

function cancel(copies: PreviewObject[], current: PreviewObject): PreviewResponse {
  if (unstarted.has(current.status)) {
    change(copies, { status: "cancelled" });
    return { status: 204 };
  }
  if (!inFlight.has(current.status)) return { status: 409 };
  change(copies, { status: "cancel_requested" });
  return { status: 202, body: current };
}

function retry(copies: PreviewObject[], current: PreviewObject): PreviewResponse {
  const { failure } = current;
  if (current.status !== "failed" || !isObject(failure) || failure.retryable !== true)
    return { status: 409 };
  change(copies, { status: "queued", failure: null, next_attempt_at: new Date().toISOString() });
  return { status: 202, body: current };
}

function reschedule(
  collections: Collections,
  copies: PreviewObject[],
  current: PreviewObject,
  input: PreviewObject,
): PreviewResponse {
  const queued = isObject(postOf(collections, current.post_id)?.queue_membership);
  if (current.status !== "scheduled" || (queued && input.scheduled_at !== undefined))
    return { status: 409 };
  change(copies, input);
  return { status: 200, body: current };
}

function repeatsSlot({ slots }: PreviewObject): boolean {
  if (!Array.isArray(slots)) return false;
  const keys = slots.filter(isObject).map((slot) => `${slot.weekday}/${slot.time}`);
  return new Set(keys).size !== keys.length;
}

const repeatedSlots: PreviewResponse = {
  status: 422,
  body: {
    error: {
      code: "validation_error",
      details: [],
      message: "Slots must be unique.",
      request_id: "ui-preview",
      retryable: false,
    },
  },
};

export function activeInstallation(
  workspaces: PreviewObject[],
  { operationId, success }: PreviewOperation,
  request: Request,
): PreviewResponse | undefined {
  const { body } = success;
  if (operationId !== "getInstallation" || !isObject(body) || !isObject(body.workspace))
    return undefined;
  const requested = request.headers.get("X-Workspace-ID");
  const active = workspaces.find((item) => item.id === requested) ?? workspaces[0];
  if (!active) return undefined;
  const workspace = Object.fromEntries(
    Object.entries(body.workspace).map(([key, value]) => [key, active[key] ?? value]),
  );
  return { status: success.status, body: { ...body, workspace } };
}

const decodeWeeklyPlan = Schema.decodeUnknownSync(
  Schema.Struct({
    name: Schema.String,
    timezone: Schema.String,
    slots: Schema.Array(Schema.Struct({ weekday: Schema.Number, time: Schema.String })),
  }),
);
const SLOT_SEARCH_DAYS = 370;

function nextFreeInstant(
  collections: Collections,
  queueId: PreviewValue | undefined,
  plan: ReturnType<typeof decodeWeeklyPlan>,
): string | undefined {
  const taken = collections
    .flatMap(({ items }) => items)
    .flatMap(({ id, queue_membership: membership }) =>
      isObject(membership) && membership.queue_id === queueId
        ? [{ id: String(id), date: String(membership.assigned_at) }]
        : [],
    );
  const today = toCalendarDate(fromDate(new Date(), plan.timezone));
  const days = queueDayCells(today, SLOT_SEARCH_DAYS);
  return [...queueSlotInstants(plan, days, taken).values()]
    .flat()
    .find((slot) => !slot.postId && Date.parse(slot.instant) > Date.now())?.instant;
}

function scheduledDistribution(
  collections: Collections,
  post: PreviewObject,
  accountId: PreviewValue,
  scheduledAt: string,
): PreviewObject {
  const account = collections
    .flatMap(({ items }) => items)
    .find((item) => item.id === accountId && "platform" in item);
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    org_id: post.org_id ?? null,
    brand_profile_id: post.brand_profile_id ?? null,
    post_id: post.id ?? null,
    platform_account_id: accountId,
    platform: account?.platform ?? null,
    status: "scheduled",
    scheduled_at: scheduledAt,
    published_at: null,
    platform_post_id: null,
    platform_url: null,
    title_override: null,
    description_override: null,
    hashtags: [],
    attempt_count: 0,
    last_attempt_at: null,
    next_attempt_at: null,
    failure: null,
    publication: null,
    created_at: now,
    updated_at: now,
  };
}

function enqueue(
  collections: Collections,
  params: Parameters,
  input: PreviewObject,
  status: number,
): PreviewResponse {
  const post = postOf(collections, String(params.post_id));
  const queue = collections
    .flatMap(({ items }) => items)
    .find((item) => item.id === input.queue_id && "slots" in item);
  if (!post || !queue || queue.brand_profile_id !== post.brand_profile_id) return { status: 404 };
  const plan = decodeWeeklyPlan(queue);
  const assignedAt = nextFreeInstant(collections, queue.id, plan);
  if (!assignedAt) return { status: 409 };
  const targets = Array.isArray(input.targets) ? input.targets.filter(isObject) : [];
  post.status = "active";
  post.queue_membership = {
    queue_id: queue.id ?? null,
    queue_name: plan.name,
    assigned_at: assignedAt,
  };
  post.distributions = targets.map((target) =>
    scheduledDistribution(collections, post, target.platform_account_id ?? null, assignedAt),
  );
  return { status, body: post };
}

export function publishingMutation(
  collections: Collections,
  { operationId, success }: PreviewOperation,
  params: Parameters,
  input: PreviewObject,
): PreviewResponse | undefined {
  if (operationId === "removePostFromQueue") return releaseFromQueue(collections, params, input);
  if (operationId === "schedulePost" && input.queue_id !== undefined)
    return enqueue(collections, params, input, success.status);
  if (["createQueue", "updateQueue"].includes(operationId) && repeatsSlot(input))
    return repeatedSlots;
  if (
    !["cancelDistribution", "retryDistribution", "updateScheduledDistribution"].includes(
      operationId,
    )
  )
    return undefined;
  const copies = copiesOf(collections, String(params.distribution_id));
  const current = copies.find((copy) => "attempt_count" in copy) ?? copies[0];
  if (!current) return { status: 404 };
  if (operationId === "cancelDistribution") return cancel(copies, current);
  if (operationId === "retryDistribution") return retry(copies, current);
  return reschedule(collections, copies, current, input);
}
