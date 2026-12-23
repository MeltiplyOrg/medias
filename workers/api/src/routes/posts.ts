import { parseProviderWireOptions } from "@medias/providers";
import { Effect } from "effect";
import type { Context, Hono } from "hono";

import { CoreApiError } from "../api-errors";
import { setApiActivityLogContext } from "../activity-logs";
import { requireActor } from "../authorization";
import * as contract from "../contract/posts";
import { registerMutation, registerQuery } from "../contract/register";
import { fromPromise } from "../effect/route";
import type { ApiWorkerEnvironment } from "../bindings";
import type { PostTargetInput, SchedulePostInput } from "../post-types";
import type { CoreRouteServices } from "./shared";

function postTarget(target: contract.PostTargetBody): PostTargetInput {
  const options = target.provider_options
    ? parseProviderWireOptions(target.provider_options)
    : undefined;
  return {
    attachmentIds: target.attachment_ids,
    descriptionOverride: target.description_override,
    hashtags: target.hashtags,
    platformAccountId: target.platform_account_id,
    providerOptions: options?.ok ? options.value : undefined,
    signature: target.signature ?? null,
    titleOverride: target.title_override,
  };
}

function composition(body: contract.CreatePostBody | contract.UpdatePostBody) {
  return {
    attachmentIds: body.attachment_ids,
    brandProfileId: body.brand_profile_id,
    defaultText: body.default_text,
    ...("expected_revision" in body && body.expected_revision !== undefined
      ? { expectedRevision: body.expected_revision }
      : {}),
    targets: body.targets?.map(postTarget),
    title: body.title,
  };
}

function schedule(body: contract.SchedulePostBody): SchedulePostInput {
  const targets = body.targets?.map(postTarget);
  if (body.queue_id !== undefined) {
    return { brandProfileId: body.brand_profile_id, targets, queueId: body.queue_id };
  }
  if (body.scheduled_at === undefined) {
    throw new CoreApiError(
      400,
      "validation_error",
      "Supply exactly one of scheduled_at or queue_id.",
    );
  }
  return {
    brandProfileId: body.brand_profile_id,
    targets,
    scheduledAt: body.scheduled_at === null ? null : new Date(body.scheduled_at),
  };
}

function listPostsOptions(query: {
  brand_profile_id?: string | undefined;
  limit: number;
  offset: number;
  queue_assigned_before?: string | undefined;
  queue_assigned_from?: string | undefined;
  queue_id?: string | undefined;
  status?: "active" | "draft" | undefined;
}) {
  const from = query.queue_assigned_from;
  const before = query.queue_assigned_before;
  return {
    ...(query.brand_profile_id ? { brandProfileId: query.brand_profile_id } : {}),
    ...(query.queue_id ? { queueId: query.queue_id } : {}),
    ...(from !== undefined && before !== undefined
      ? { queueWindow: { end: new Date(before), start: new Date(from) } }
      : {}),
    limit: query.limit,
    offset: query.offset,
    ...(query.status ? { status: query.status } : {}),
  };
}

function setPostActivityContext(
  c: Context<ApiWorkerEnvironment>,
  brandProfileId: string,
  postId: string,
): void {
  setApiActivityLogContext(c, { brandProfileId, postId });
}

function registerPostQueries(app: Hono<ApiWorkerEnvironment>, services: CoreRouteServices): void {
  registerQuery(app, contract.listPosts, (c, _params, query) =>
    Effect.gen(function* () {
      const postService = yield* fromPromise(services.posts);
      return yield* postService.listPosts(c.env, requireActor(c).claims, listPostsOptions(query));
    }),
  );

  registerQuery(app, contract.getPost, (c, { post_id: postId }) =>
    Effect.gen(function* () {
      const postService = yield* fromPromise(services.posts);
      const post = yield* postService.getPost(c.env, requireActor(c).claims, postId);
      setPostActivityContext(c, post.brand_profile_id, postId);
      return post;
    }),
  );
}

function registerPostCompositionMutations(
  app: Hono<ApiWorkerEnvironment>,
  services: CoreRouteServices,
): void {
  registerMutation(app, contract.createPost, (c, { body, idempotencyKey }) =>
    Effect.gen(function* () {
      const postService = yield* fromPromise(services.posts);
      const result = yield* postService.createPost(
        c.env,
        requireActor(c).claims,
        composition(body),
        idempotencyKey,
        c.get("requestId"),
      );
      setApiActivityLogContext(
        c,
        result.replayed
          ? { brandProfileId: body.brand_profile_id }
          : { brandProfileId: body.brand_profile_id, postId: result.value.id },
      );
      return result;
    }),
  );

  registerMutation(app, contract.updatePost, (c, { body, idempotencyKey, params }) =>
    Effect.gen(function* () {
      const postService = yield* fromPromise(services.posts);
      const result = yield* postService.updatePost(
        c.env,
        requireActor(c).claims,
        params.post_id,
        composition(body),
        idempotencyKey,
        c.get("requestId"),
      );
      setPostActivityContext(c, body.brand_profile_id, params.post_id);
      return result;
    }),
  );

  registerMutation(app, contract.deletePost, (c, { body, idempotencyKey, params }) =>
    Effect.gen(function* () {
      const postService = yield* fromPromise(services.posts);
      const result = yield* postService.deletePost(
        c.env,
        requireActor(c).claims,
        params.post_id,
        {
          brandProfileId: body.brand_profile_id,
          ...(requireActor(c).apiKey?.permissions.includes("content:delete-published") ===
            false && { restrictPublished: true }),
        },
        idempotencyKey,
        c.get("requestId"),
      );
      setPostActivityContext(c, body.brand_profile_id, params.post_id);
      return result;
    }),
  );
}

function registerPostScheduleMutation(
  app: Hono<ApiWorkerEnvironment>,
  services: CoreRouteServices,
): void {
  registerMutation(app, contract.schedulePost, (c, { body, idempotencyKey, params }) =>
    Effect.gen(function* () {
      const input = yield* fromPromise(async () => schedule(body));
      const postService = yield* fromPromise(services.posts);
      const result = yield* postService.schedulePost(
        c.env,
        requireActor(c).claims,
        params.post_id,
        input,
        idempotencyKey,
        { requestId: c.get("requestId"), traceparent: c.get("traceparent") },
      );
      setPostActivityContext(c, input.brandProfileId, params.post_id);
      return result;
    }),
  );
}

export function registerPostRoutes(
  app: Hono<ApiWorkerEnvironment>,
  services: CoreRouteServices,
): void {
  registerPostQueries(app, services);
  registerPostCompositionMutations(app, services);
  registerPostScheduleMutation(app, services);
}
