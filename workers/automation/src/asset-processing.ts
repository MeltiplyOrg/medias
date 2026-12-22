import { Effect } from "effect";
import type { EffectTransactionClient } from "@medias/database";
import { loadWorkspaceEntitlementOrDefault } from "@medias/database/entitlements";
import {
  ASSET_UPLOAD_POLICY,
  assetOrphanGraceSeconds,
  type DatabaseError,
  COMMUNITY_LIMITS,
  effectiveEntitlementLimits,
  errorMessage,
} from "@medias/domain";
import { readyObjectKey, type ObjectStore } from "@medias/storage";
import { inspectMedia, MediaInspectionError } from "./media-inspector";
import { deleteObjectsAndSettleEffect } from "./object-cleanup";

import { withSystemTransactionEffect } from "./database";
import { assetLeaseSeconds, claimJobLease, finishJobLease } from "./job-lease";
import { RetryableJobError, TerminalJobError } from "./effect/index";
import { entitlementsEnforced, type AutomationEnv } from "./env";
import { AutomationError, automationError, toError as asError } from "./errors";

export interface MediaProfile {
  readonly allowed_content_types: readonly string[];
  readonly max_long_edge: number;
  readonly name: string;
}

const PROTECTED_COPY_TTL_SECONDS = 900;

const imageProfile: MediaProfile = {
  allowed_content_types: ["image/jpeg", "image/png", "image/webp"],
  max_long_edge: 4096,
  name: "image_auto_4096_long_edge",
};

const videoProfile: MediaProfile = {
  allowed_content_types: ["video/mp4"],
  max_long_edge: 1920,
  name: "video_h264_aac_1920x1080",
};

const orphanGraceDays = assetOrphanGraceSeconds / (24 * 60 * 60);

export type ProcessingAsset = {
  readonly asset_type: string;
  readonly brand_profile_id: string;
  readonly id: string;
  readonly mime_type: string | null;
  readonly org_id: string;
  readonly source_etag: string | null;
  readonly source_sha256: string | null;
  readonly status: string;
};

interface ObjectRow extends Record<string, unknown> {
  bytes: number | string | null;
  content_type: string | null;
  etag: string | null;
  id: string;
  r2_key: string;
  reserved_bytes: number | string | null;
  sha256: string | null;
}

interface StagedObjectRow extends ObjectRow {
  status: string;
}

interface CommittedObjectRow extends Record<string, unknown> {
  bytes: number | string | null;
  content_type: string | null;
  duration_sec: number | string | null;
  height: number | null;
  r2_key: string;
  width: number | null;
}

export interface ProcessingSource {
  bytes: number;
  contentType: string;
  key: string;
  objectId: string;
  promoted?: boolean;
  sourceEtag?: string | null;
  sourceSha256?: string | null;
  supersedeOriginalId?: string | null;
}

export interface ProfileReservation {
  readonly renditionId: string;
}

function bytesOf(value: unknown): number {
  if (value === null || value === undefined) return 0;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : 0;
}

export function profileForAsset(
  asset: ProcessingAsset,
): Effect.Effect<MediaProfile, TerminalJobError> {
  if (asset.asset_type === "video") return Effect.succeed(videoProfile);
  if (asset.asset_type === "image") return Effect.succeed(imageProfile);
  return Effect.fail(
    new TerminalJobError({
      code: "unsupported_asset_type",
      message: `Media of type "${asset.asset_type}" cannot be processed.`,
    }),
  );
}

function verifyObject(
  objectStore: ObjectStore,
  key: string,
  expected: {
    bytes: number;
    contentType: string;
    etag?: string | null;
    sha256?: string | null;
  },
): Effect.Effect<
  { etag: string | null; sha256: string | null },
  RetryableJobError | TerminalJobError
> {
  return Effect.gen(function* () {
    const live = yield* Effect.tryPromise({
      catch: () =>
        new RetryableJobError({
          cause: "head_failed",
          message: "Object storage did not answer the verification read.",
        }),
      try: () => objectStore.head(key),
    });
    if (!live) {
      return yield* Effect.fail(
        new TerminalJobError({
          code: "stored_object_missing",
          message: "The stored media could not be found. Upload the file again.",
        }),
      );
    }
    if (live.size !== expected.bytes) {
      return yield* Effect.fail(
        new TerminalJobError({
          code: "stored_object_mismatch",
          message: "The stored media no longer matches the verified size. Upload the file again.",
        }),
      );
    }
    if (live.contentType?.toLowerCase() !== expected.contentType.toLowerCase()) {
      return yield* Effect.fail(
        new TerminalJobError({
          code: "stored_object_mismatch",
          message:
            "The stored media no longer matches the verified media type. Upload the file again.",
        }),
      );
    }
    if (expected.sha256 && live.sha256 && expected.sha256 !== live.sha256) {
      return yield* Effect.fail(
        new TerminalJobError({
          code: "source_checksum_changed",
          message:
            "The uploaded file's checksum changed after verification. Upload the file again.",
        }),
      );
    }
    if (expected.etag && live.etag !== expected.etag) {
      return yield* Effect.fail(
        new TerminalJobError({
          code: "source_identity_changed",
          message:
            "The uploaded file no longer matches the bytes that were verified. Upload the file again.",
        }),
      );
    }
    return { etag: live.etag ?? null, sha256: live.sha256 ?? null };
  });
}

const chargedCapacitySql = `SELECT
         (SELECT COALESCE(SUM(GREATEST(COALESCE(object.bytes, 0),
                                     COALESCE(object.reserved_bytes, 0))), 0)
            FROM asset_objects AS object
           WHERE object.org_id = $1
             AND object.status <> 'deleted') AS resident_bytes,
         (SELECT COALESCE(SUM(reservation.bytes), 0)
            FROM asset_quota_reservations AS reservation
           WHERE reservation.org_id = $1
             AND reservation.state = 'reserved') AS reserved_bytes`;

interface CapacityWindow {
  ceiling: number | null;
  charged: number;
}

function lockCapacityWindow(
  client: EffectTransactionClient,
  organizationId: string,
  env: AutomationEnv,
): Effect.Effect<CapacityWindow, TerminalJobError> {
  return Effect.gen(function* () {
    const capacityReadFailed = () =>
      new TerminalJobError({
        code: "capacity_read_failed",
        message: "This workspace's storage usage could not be confirmed. Try again.",
      });
    const organization = yield* client
      .query<{ id: string }>(`SELECT id FROM organizations WHERE id = $1 FOR UPDATE`, [
        organizationId,
      ])
      .pipe(Effect.mapError(capacityReadFailed));
    if (!organization.rows[0]) {
      return yield* Effect.fail(
        new TerminalJobError({
          code: "organization_missing",
          message: "The owning workspace is no longer available.",
        }),
      );
    }
    const charged = yield* client
      .query<{
        reserved_bytes: string;
        resident_bytes: string;
      }>(chargedCapacitySql, [organizationId])
      .pipe(Effect.mapError(capacityReadFailed));
    const row = charged.rows[0];
    const ceiling = entitlementsEnforced(env)
      ? effectiveEntitlementLimits(
          yield* loadWorkspaceEntitlementOrDefault(client, organizationId).pipe(
            Effect.mapError(capacityReadFailed),
          ),
        ).maxStorageBytes
      : COMMUNITY_LIMITS.max_storage_bytes;
    return {
      ceiling,
      charged: bytesOf(row?.resident_bytes) + bytesOf(row?.reserved_bytes),
    } satisfies CapacityWindow;
  });
}

function reserveOriginalPromotion(
  env: AutomationEnv,
  asset: ProcessingAsset,
  destination: {
    key: string;
    supersede?: {
      holdSeconds: number;
      objectId: string;
    };
    reservedBytes: number;
  },
): Effect.Effect<{ objectId: string }, Error> {
  return withSystemTransactionEffect(env, (client) =>
    Effect.gen(function* () {
      const current = yield* client.query<{ status: string }>(
        `SELECT status FROM assets WHERE id = $1 AND org_id = $2 FOR UPDATE`,
        [asset.id, asset.org_id],
      );
      if (current.rows[0]?.status !== "processing") {
        return yield* Effect.fail(
          new RetryableJobError({
            cause: "asset_no_longer_processing",
            message:
              "This upload is no longer being processed; the attempt will re-check and stop.",
          }),
        );
      }
      const window = yield* lockCapacityWindow(client, asset.org_id, env);
      if (destination.supersede) {
        const superseded = yield* client.query<{ id: string }>(
          `UPDATE asset_objects
           SET status = 'superseded',
               write_hold_until = GREATEST(
                 COALESCE(write_hold_until, now()),
                 now() + make_interval(secs => $2)
               ),
               updated_at = now()
           WHERE id = $1 AND status = 'ready'
           RETURNING id`,
          [destination.supersede.objectId, destination.supersede.holdSeconds],
        );
        if (!superseded.rows[0]) {
          return yield* Effect.fail(
            new TerminalJobError({
              code: "promotion_source_changed",
              message: "The stored original changed underneath this attempt. Try again.",
            }),
          );
        }
      }
      const pending = yield* client.query<{
        id: string;
        reserved_bytes: number | string | null;
      }>(
        `SELECT id, reserved_bytes
         FROM asset_objects
         WHERE asset_id = $1 AND r2_key = $2 AND status = 'writing'`,
        [asset.id, destination.key],
      );
      const existing = pending.rows[0];
      if (!existing) {
        const headroom =
          window.ceiling === null
            ? destination.reservedBytes
            : Math.max(0, window.ceiling - window.charged);
        if (headroom < destination.reservedBytes) {
          return yield* Effect.fail(
            new TerminalJobError({
              code: "storage_limit_reached",
              message:
                "Promoting this file needs storage space that is not available. Remove other media and try again.",
            }),
          );
        }
        yield* client.query(
          `INSERT INTO asset_objects
             (org_id, asset_id, brand_profile_id, kind, r2_key,
              reserved_bytes, content_type, status, write_hold_until)
           VALUES ($1, $2, $3, 'original', $4, $5, $6, 'writing',
                   now() + make_interval(secs => $7))
           ON CONFLICT DO NOTHING`,
          [
            asset.org_id,
            asset.id,
            asset.brand_profile_id,
            destination.key,
            destination.reservedBytes,
            asset.mime_type,
            PROTECTED_COPY_TTL_SECONDS,
          ],
        );
      }
      const held = yield* client.query<{ id: string; write_hold_until: Date }>(
        `UPDATE asset_objects
         SET write_hold_until = GREATEST(
               COALESCE(write_hold_until, now()),
               now() + make_interval(secs => $2)
             ),
             updated_at = now()
         WHERE asset_id = $1 AND r2_key = $3 AND status = 'writing'
         RETURNING id, write_hold_until`,
        [asset.id, PROTECTED_COPY_TTL_SECONDS, destination.key],
      );
      const row = held.rows[0];
      if (!row) {
        return yield* Effect.fail(
          new AutomationError({
            message: "the reserved protected object could not be inventoried",
          }),
        );
      }
      return { objectId: row.id };
    }),
  ).pipe(Effect.mapError(asError));
}

function settleOriginalPromotion(
  env: AutomationEnv,
  objectId: string,
  measured: {
    bytes: number;
    contentType: string;
    etag: string | null;
    sha256: string | null;
  },
): Effect.Effect<void, Error> {
  return withSystemTransactionEffect(env, (client) =>
    Effect.gen(function* () {
      const settled = yield* client.query<{ id: string }>(
        `UPDATE asset_objects
         SET status = 'ready',
             bytes = $2,
             reserved_bytes = NULL,
             etag = $3,
             sha256 = $4,
             content_type = $5,
             updated_at = now()
         WHERE id = $1 AND status = 'writing'
         RETURNING id`,
        [objectId, measured.bytes, measured.etag, measured.sha256, measured.contentType],
      );
      if (!settled.rows[0]) {
        return yield* Effect.fail(
          new AutomationError({ message: "the pending original promotion was already settled" }),
        );
      }
    }),
  ).pipe(Effect.mapError(asError));
}

export function resolveSource(
  env: AutomationEnv,
  objectStore: ObjectStore,
  asset: ProcessingAsset,
): Effect.Effect<ProcessingSource, Error> {
  return Effect.gen(function* () {
    const originalKey = readyObjectKey(asset.org_id, asset.id, "original");
    const committedOriginal = yield* withSystemTransactionEffect(env, (client) =>
      client
        .query<ObjectRow>(
          `SELECT id, r2_key, bytes, reserved_bytes, etag, sha256,
                  content_type
           FROM asset_objects
           WHERE asset_id = $1 AND kind = 'original' AND status = 'ready'
           ORDER BY created_at DESC
           LIMIT 1`,
          [asset.id],
        )
        .pipe(Effect.map((result) => result.rows[0])),
    ).pipe(Effect.mapError(asError));
    const staged = yield* withSystemTransactionEffect(env, (client) =>
      client
        .query<StagedObjectRow>(
          `SELECT id, r2_key, bytes, reserved_bytes, etag, sha256,
                  content_type, status
           FROM asset_objects
           WHERE asset_id = $1 AND kind = 'staging'
           ORDER BY created_at DESC
           LIMIT 1`,
          [asset.id],
        )
        .pipe(Effect.map((result) => result.rows[0])),
    ).pipe(Effect.mapError(asError));

    if (committedOriginal && committedOriginal.r2_key === originalKey) {
      const expectedBytes = bytesOf(committedOriginal.bytes);
      const contentType = committedOriginal.content_type ?? staged?.content_type ?? asset.mime_type;
      if (expectedBytes === 0 || !contentType) {
        return yield* Effect.fail(
          new TerminalJobError({
            code: "promoted_source_missing",
            message: "The stored original for this upload is missing. Upload the file again.",
          }),
        );
      }
      const pinnedSha = staged?.sha256 ?? asset.source_sha256;
      yield* verifyObject(objectStore, originalKey, {
        bytes: expectedBytes,
        contentType,
        etag: committedOriginal.etag,
        sha256: pinnedSha,
      });
      return {
        bytes: expectedBytes,
        contentType,
        key: committedOriginal.r2_key,
        objectId: committedOriginal.id,
        promoted: true,
      };
    }

    const stagedBytes = bytesOf(staged?.bytes) || bytesOf(staged?.reserved_bytes);
    const stagedUsable =
      staged !== undefined &&
      (staged.status === "writing" || staged.status === "ready") &&
      stagedBytes > 0 &&
      staged.content_type !== null;
    const supersededSource = yield* withSystemTransactionEffect(env, (client) =>
      client
        .query<ObjectRow>(
          `SELECT id, r2_key, bytes, reserved_bytes, etag, sha256,
                  content_type
           FROM asset_objects
           WHERE asset_id = $1 AND kind = 'original' AND status = 'superseded'
             AND write_hold_until > now()
           ORDER BY created_at DESC
           LIMIT 1`,
          [asset.id],
        )
        .pipe(Effect.map((result) => result.rows[0])),
    ).pipe(Effect.mapError(asError));
    const sourceRow = stagedUsable ? staged : (committedOriginal ?? supersededSource);
    const sourceBytes = bytesOf(sourceRow?.bytes) || bytesOf(sourceRow?.reserved_bytes);
    if (!sourceRow || sourceBytes === 0 || !sourceRow.content_type) {
      return yield* Effect.fail(
        new TerminalJobError({
          code:
            staged === undefined || bytesOf(staged.bytes) + bytesOf(staged.reserved_bytes) === 0
              ? "staged_upload_unverified"
              : "promoted_source_missing",
          message: "The uploaded file is missing or was never verified. Upload the file again.",
        }),
      );
    }

    const pinnedSourceEtag = sourceRow.etag ?? (sourceRow === staged ? asset.source_etag : null);
    const pinnedSourceSha = sourceRow.sha256 ?? staged?.sha256 ?? asset.source_sha256;
    const sourceVerified = yield* verifyObject(objectStore, sourceRow.r2_key, {
      bytes: sourceBytes,
      contentType: sourceRow.content_type,
      etag: pinnedSourceEtag,
      sha256: pinnedSourceSha,
    });

    return {
      bytes: sourceBytes,
      contentType: sourceRow.content_type,
      key: sourceRow.r2_key,
      objectId: sourceRow.id,
      promoted: false,
      sourceEtag: pinnedSourceEtag ?? sourceVerified.etag,
      sourceSha256: pinnedSourceSha ?? sourceVerified.sha256,
      supersedeOriginalId:
        committedOriginal && committedOriginal.r2_key !== originalKey ? committedOriginal.id : null,
    } satisfies ProcessingSource;
  });
}

function promoteSourceToOriginal(
  env: AutomationEnv,
  objectStore: ObjectStore,
  asset: ProcessingAsset,
  source: ProcessingSource,
): Effect.Effect<{ readonly objectId: string }, Error> {
  return Effect.gen(function* () {
    const originalKey = readyObjectKey(asset.org_id, asset.id, "original");
    const reserved = yield* reserveOriginalPromotion(env, asset, {
      key: originalKey,
      reservedBytes: source.bytes,
      ...(source.supersedeOriginalId
        ? {
            supersede: {
              holdSeconds:
                ASSET_UPLOAD_POLICY.sessionTtlSeconds + ASSET_UPLOAD_POLICY.signedUrlTtlSeconds,
              objectId: source.supersedeOriginalId,
            },
          }
        : {}),
    });

    const copy = objectStore.copyObject?.bind(objectStore);
    if (!copy) {
      return yield* Effect.fail(
        new RetryableJobError({
          cause: "copy_unsupported",
          message: "Object storage cannot promote the uploaded file.",
        }),
      );
    }

    const copied = yield* Effect.tryPromise({
      catch: automationError("asset processing operation failed"),
      try: () =>
        copy(source.key, originalKey, {
          contentType: source.contentType,
          ifDestinationAbsent: true,
          ifSourceEtagMatches: source.sourceEtag ?? undefined,
        }),
    });
    if (!copied) {
      yield* verifyObject(objectStore, source.key, {
        bytes: source.bytes,
        contentType: source.contentType,
        etag: source.sourceEtag ?? null,
        sha256: source.sourceSha256 ?? null,
      });
    }
    const promoted =
      copied ??
      (yield* Effect.tryPromise({
        catch: automationError("asset processing operation failed"),
        try: () => objectStore.head(originalKey),
      }));
    if (!promoted) {
      return yield* Effect.fail(
        new TerminalJobError({
          code: "source_identity_changed",
          message:
            "The uploaded file no longer matches the bytes that were verified. Upload the file again.",
        }),
      );
    }
    const verified = yield* verifyObject(objectStore, originalKey, {
      bytes: source.bytes,
      contentType: source.contentType,
      etag: copied?.etag ?? promoted.etag ?? null,
      sha256: source.sourceSha256 ?? null,
    });

    yield* settleOriginalPromotion(env, reserved.objectId, {
      bytes: source.bytes,
      contentType: source.contentType,
      etag: promoted.etag ?? verified.etag,
      sha256: source.sourceSha256 ?? verified.sha256,
    });
    yield* withSystemTransactionEffect(env, (client) =>
      client.query(
        `UPDATE assets
         SET promoted_at = COALESCE(promoted_at, now()), updated_at = now()
         WHERE id = $1`,
        [asset.id],
      ),
    ).pipe(Effect.mapError(asError));

    return { objectId: reserved.objectId };
  });
}

export function reserveRendition(
  env: AutomationEnv,
  asset: ProcessingAsset,
  profile: MediaProfile,
): Effect.Effect<ProfileReservation, Error> {
  return withSystemTransactionEffect(env, (client) =>
    Effect.gen(function* () {
      const rendition = yield* client.query<{ id: string }>(
        `INSERT INTO asset_renditions
           (org_id, asset_id, brand_profile_id, profile, status)
         VALUES ($1, $2, $3, $4, 'processing')
         ON CONFLICT (asset_id, profile) DO NOTHING
         RETURNING id`,
        [asset.org_id, asset.id, asset.brand_profile_id, profile.name],
      );
      const renditionId =
        rendition.rows[0]?.id ??
        (yield* client.query<{ id: string }>(
          `SELECT id FROM asset_renditions WHERE asset_id = $1 AND profile = $2`,
          [asset.id, profile.name],
        )).rows[0]?.id;
      if (!renditionId) {
        return yield* Effect.fail(
          new AutomationError({ message: "the rendition row could not be inventoried" }),
        );
      }
      return { renditionId } satisfies ProfileReservation;
    }),
  ).pipe(Effect.mapError(asError));
}

function touchAssetUpdatedAt(
  client: EffectTransactionClient,
  assetId: string,
  organizationId: string,
): Effect.Effect<void, DatabaseError> {
  return client
    .query(
      `UPDATE assets
       SET updated_at = now()
       WHERE id = $1 AND org_id = $2 AND status = 'processing'`,
      [assetId, organizationId],
    )
    .pipe(Effect.asVoid);
}

export function produceRendition(
  env: AutomationEnv,
  objectStore: ObjectStore,
  asset: ProcessingAsset,
  source: ProcessingSource,
  reservation: ProfileReservation,
  profile: MediaProfile,
): Effect.Effect<void, Error> {
  return Effect.gen(function* () {
    yield* withSystemTransactionEffect(env, (client) =>
      touchAssetUpdatedAt(client, asset.id, asset.org_id),
    ).pipe(Effect.mapError(asError));

    const readRange = objectStore.readRange?.bind(objectStore);
    if (!readRange) {
      return yield* Effect.fail(
        new RetryableJobError({
          cause: "range_read_unsupported",
          message: "Object storage cannot inspect the uploaded media.",
        }),
      );
    }
    const inspected = yield* Effect.tryPromise({
      catch: (cause) => {
        if (cause instanceof MediaInspectionError) {
          return new TerminalJobError({ code: cause.code, message: cause.message });
        }
        return new RetryableJobError({
          cause: "media_inspection_failed",
          message: errorMessage(cause, "The uploaded media could not be inspected."),
        });
      },
      try: () =>
        inspectMedia(
          (offset, maximumBytes) => readRange(source.key, offset, maximumBytes),
          source.bytes,
          source.contentType,
        ),
    });

    if (!profile.allowed_content_types.includes(inspected.contentType)) {
      return yield* Effect.fail(
        new TerminalJobError({
          code: "unsupported_media",
          message: `The uploaded ${inspected.contentType} file is not accepted as publish-ready media. Convert it before uploading.`,
        }),
      );
    }
    if (Math.max(inspected.width, inspected.height) > profile.max_long_edge) {
      return yield* Effect.fail(
        new TerminalJobError({
          code: "media_dimensions_exceeded",
          message: `The uploaded media is ${inspected.width}×${inspected.height}; resize it to a long edge of at most ${profile.max_long_edge} pixels before uploading.`,
        }),
      );
    }
    const originalObjectId =
      source.promoted === false
        ? (yield* promoteSourceToOriginal(env, objectStore, asset, source)).objectId
        : source.objectId;
    yield* commitOriginalAccepted(env, asset, reservation, originalObjectId, {
      content_type: inspected.contentType,
      duration_seconds: inspected.durationSeconds,
      height: inspected.height,
      width: inspected.width,
    });
  });
}

const demotedOriginalSuperseded = {
  code: "original_superseded",
  message: "The committed verified rendition superseded this unverified original reference.",
} as const;

function settleDemotedOriginalRendition(
  client: EffectTransactionClient,
  assetId: string,
  failure: { code: string; message: string },
): Effect.Effect<void, DatabaseError> {
  return client
    .query(
      `UPDATE asset_renditions
       SET status = 'failed', failure_code = $2, failure_message = $3,
           failure_at = now(), updated_at = now()
       WHERE asset_id = $1
         AND profile = 'original'
         AND status = 'processing'
         AND object_id IS NULL`,
      [assetId, failure.code, failure.message],
    )
    .pipe(Effect.asVoid);
}

function markAssetReady(
  client: EffectTransactionClient,
  asset: ProcessingAsset,
  media: {
    durationSeconds: number | null;
    height: number | null;
    width: number | null;
  },
): Effect.Effect<void, DatabaseError> {
  return client
    .query(
      `UPDATE assets
       SET status = 'ready',
           width = $2, height = $3, duration_sec = $4,
           failure_code = NULL, failure_message = NULL,
           failure_retryable = NULL, failure_at = NULL,
           updated_at = now()
       WHERE id = $1 AND status = 'processing'`,
      [asset.id, media.width, media.height, media.durationSeconds],
    )
    .pipe(Effect.map(() => undefined));
}

function commitOriginalAccepted(
  env: AutomationEnv,
  asset: ProcessingAsset,
  reservation: ProfileReservation,
  originalObjectId: string,
  media: {
    content_type: string;
    duration_seconds: number | null;
    height: number | null;
    width: number | null;
  },
): Effect.Effect<void, Error> {
  return withSystemTransactionEffect(env, (client) =>
    Effect.gen(function* () {
      yield* client.query(`SELECT id FROM assets WHERE id = $1 FOR UPDATE`, [asset.id]);
      yield* client.query(
        `UPDATE asset_objects
         SET width = $2, height = $3, duration_sec = $4, content_type = $5,
             updated_at = now()
         WHERE id = $1 AND status = 'ready'`,
        [originalObjectId, media.width, media.height, media.duration_seconds, media.content_type],
      );
      yield* client.query(
        `UPDATE asset_renditions
         SET status = 'ready', object_id = $2,
             failure_code = NULL, failure_message = NULL, failure_at = NULL,
             updated_at = now()
         WHERE id = $1`,
        [reservation.renditionId, originalObjectId],
      );
      yield* client.query(
        `UPDATE asset_objects
         SET status = 'superseded', updated_at = now()
         WHERE asset_id = $1
           AND kind = 'rendition'
           AND status = 'writing'
           AND reserved_bytes IS NOT NULL`,
        [asset.id],
      );
      yield* settleDemotedOriginalRendition(client, asset.id, demotedOriginalSuperseded);
      yield* markAssetReady(client, asset, {
        durationSeconds: media.duration_seconds,
        height: media.height,
        width: media.width,
      });
    }),
  ).pipe(Effect.mapError(asError));
}

function retireStagingInTransaction(
  client: EffectTransactionClient,
  assetId: string,
): Effect.Effect<void, DatabaseError> {
  return client
    .query(
      `UPDATE asset_objects
       SET status = 'superseded',
           write_hold_until = GREATEST(
             COALESCE(
               write_hold_until,
               COALESCE((
                 SELECT MAX(session.expires_at)
                 FROM asset_upload_sessions AS session
                 WHERE session.asset_id = $1
               ), now())
                 + make_interval(secs => $2)
             ),
             now()
           ),
           updated_at = now()
       WHERE asset_id = $1 AND kind = 'staging'
         AND status IN ('writing', 'ready')`,
      [assetId, ASSET_UPLOAD_POLICY.signedUrlTtlSeconds],
    )
    .pipe(Effect.asVoid);
}

export function retireStaging(env: AutomationEnv, assetId: string): Effect.Effect<void, Error> {
  return withSystemTransactionEffect(env, (client) =>
    retireStagingInTransaction(client, assetId),
  ).pipe(Effect.mapError(asError));
}

const unsupportedProcessingCodes = new Set([
  "unsupported_asset_type",
  "unsupported_media",
  "unsupported_media_type",
]);

interface PublicAssetProcessingFailure {
  code: string;
  message: string;
}

export function publicAssetProcessingFailure(
  assetType: string,
  failure: { code: string; message: string },
): PublicAssetProcessingFailure {
  const kind = assetType === "video" ? "video" : "image";
  if (unsupportedProcessingCodes.has(failure.code)) {
    return {
      code: failure.code,
      message:
        "This file type is not supported. Use a JPEG, PNG, or WebP image, or an MP4/H.264 video with AAC or no audio.",
    };
  }
  if (failure.code === "corrupt_media") {
    return {
      code: failure.code,
      message: `This ${kind} appears corrupt or incomplete. Export it again and upload it again.`,
    };
  }
  return {
    code: failure.code,
    message: `This ${kind} could not be processed. Export it again and upload it again.`,
  };
}

export function failAssetInTransaction(
  client: EffectTransactionClient,
  assetId: string,
  reservation: Pick<ProfileReservation, "renditionId"> | undefined,
  failure: { code: string; message: string },
  assetType = "image",
): Effect.Effect<void, DatabaseError> {
  const publicFailure = publicAssetProcessingFailure(assetType, failure);
  return Effect.gen(function* () {
    yield* client.query(`SELECT id FROM assets WHERE id = $1 FOR UPDATE`, [assetId]);
    if (reservation) {
      yield* client.query(
        `UPDATE asset_renditions
         SET status = 'failed', failure_code = $2, failure_message = $3,
             failure_at = now(), updated_at = now()
         WHERE id = $1 AND status = 'processing'`,
        [reservation.renditionId, publicFailure.code, publicFailure.message],
      );
    } else {
      yield* client.query(
        `UPDATE asset_renditions
         SET status = 'failed', failure_code = $2, failure_message = $3,
             failure_at = now(), updated_at = now()
         WHERE asset_id = $1 AND status = 'processing'`,
        [assetId, publicFailure.code, publicFailure.message],
      );
    }
    yield* client.query(
      `UPDATE asset_objects
       SET status = 'superseded', updated_at = now()
       WHERE asset_id = $1
         AND status = 'writing'
         AND reserved_bytes IS NOT NULL`,
      [assetId],
    );
    yield* retireStagingInTransaction(client, assetId);
    yield* client.query(
      `UPDATE asset_objects AS object
       SET status = 'superseded', updated_at = now()
       WHERE object.asset_id = $1
         AND object.kind = 'original'
         AND object.status = 'ready'
         AND NOT EXISTS (
           SELECT 1
           FROM asset_renditions AS rendition
           WHERE rendition.object_id = object.id
         )`,
      [assetId],
    );
    yield* settleDemotedOriginalRendition(client, assetId, publicFailure);
    yield* client.query(
      `UPDATE assets
       SET status = 'failed',
           failure_code = $2,
           failure_message = $3,
           failure_retryable = false,
           failure_at = now(),
           orphaned_at = CASE
             WHEN EXISTS (
               SELECT 1 FROM post_attachments WHERE asset_id = $1
             ) THEN NULL
             ELSE COALESCE(orphaned_at, now())
           END,
           orphan_delete_after = CASE
             WHEN EXISTS (
               SELECT 1 FROM post_attachments WHERE asset_id = $1
             ) THEN NULL
             ELSE COALESCE(orphan_delete_after, now() + make_interval(days => $4))
           END,
           updated_at = now()
       WHERE id = $1 AND status = 'processing'`,
      [assetId, publicFailure.code, publicFailure.message, orphanGraceDays],
    );
  });
}

export type AssetProcessingClaim =
  | { readonly state: "claimed"; readonly asset: ProcessingAsset }
  | { readonly state: "missing" | "processing" | "settled" };

export function claimAssetProcessingJob(
  env: AutomationEnv,
  eventKey: string,
  assetId: string,
  organizationId: string,
): Effect.Effect<AssetProcessingClaim, Error> {
  return withSystemTransactionEffect(env, (client) =>
    Effect.gen(function* () {
      const lease = yield* claimJobLease(client, {
        aggregateId: assetId,
        aggregateType: "asset",
        eventKey,
        jobType: "asset.processing.requested",
        leaseSeconds: assetLeaseSeconds("asset.processing.requested"),
        orgId: organizationId,
      });
      if (lease !== "claimed") return { state: lease } satisfies AssetProcessingClaim;
      const loaded = yield* client.query<ProcessingAsset>(
        `SELECT id, org_id, brand_profile_id, asset_type, status,
                mime_type, source_etag, source_sha256
         FROM assets
         WHERE id = $1 AND org_id = $2`,
        [assetId, organizationId],
      );
      const row = loaded.rows[0];
      if (!row) {
        yield* finishJobLease(client, eventKey, "skipped");
        return { state: "missing" } satisfies AssetProcessingClaim;
      }
      if (row.status === "processing") {
        yield* touchAssetUpdatedAt(client, row.id, row.org_id);
      }
      const asset: ProcessingAsset = {
        asset_type: row.asset_type,
        brand_profile_id: row.brand_profile_id,
        id: row.id,
        mime_type: row.mime_type,
        org_id: row.org_id,
        source_etag: row.source_etag,
        source_sha256: row.source_sha256,
        status: row.status,
      };
      return { state: "claimed", asset } satisfies AssetProcessingClaim;
    }),
  ).pipe(Effect.mapError(asError));
}

export function finishAssetProcessingJob(
  env: AutomationEnv,
  eventKey: string,
  outcome: "failed" | "skipped" | "succeeded",
  assetId?: string,
  options: { readonly error?: string } = {},
): Effect.Effect<void, Error> {
  return withSystemTransactionEffect(env, (client) =>
    finishJobLease(client, eventKey, outcome, { aggregateId: assetId, error: options.error }),
  ).pipe(Effect.mapError(asError));
}

export function markAssetProcessingFailed(
  env: AutomationEnv,
  eventKey: string,
  asset: ProcessingAsset,
  reservation: ProfileReservation | undefined,
  failure: { readonly code: string; readonly message: string },
): Effect.Effect<void, Error> {
  return withSystemTransactionEffect(env, (client) =>
    Effect.gen(function* () {
      yield* failAssetInTransaction(client, asset.id, reservation, failure, asset.asset_type);
      yield* finishJobLease(client, eventKey, "succeeded", { aggregateId: asset.id });
    }),
  ).pipe(Effect.mapError(asError));
}

export function adoptCommittedRendition(
  env: AutomationEnv,
  objectStore: ObjectStore,
  asset: ProcessingAsset,
  profile: MediaProfile,
): Effect.Effect<boolean, Error> {
  return Effect.gen(function* () {
    const committed = yield* withSystemTransactionEffect(env, (client) =>
      client
        .query<CommittedObjectRow>(
          `SELECT object.r2_key, object.bytes, object.content_type,
                  object.width, object.height, object.duration_sec
           FROM asset_renditions AS rendition
           JOIN asset_objects AS object
             ON object.id = rendition.object_id AND object.status = 'ready'
           WHERE rendition.asset_id = $1 AND rendition.profile = $2`,
          [asset.id, profile.name],
        )
        .pipe(Effect.map((result) => result.rows[0])),
    ).pipe(Effect.mapError(asError));
    if (!committed) return false;
    const contentType = committed.content_type ?? asset.mime_type;
    if (!contentType) return false;
    yield* verifyObject(objectStore, committed.r2_key, {
      bytes: bytesOf(committed.bytes),
      contentType,
    });
    yield* withSystemTransactionEffect(env, (client) =>
      Effect.gen(function* () {
        yield* client.query(`SELECT id FROM assets WHERE id = $1 FOR UPDATE`, [asset.id]);
        yield* settleDemotedOriginalRendition(client, asset.id, demotedOriginalSuperseded);
        yield* markAssetReady(client, asset, {
          durationSeconds: committed.duration_sec === null ? null : Number(committed.duration_sec),
          height: committed.height,
          width: committed.width,
        });
      }),
    ).pipe(Effect.mapError(asError));
    return true;
  });
}

export function releaseStaleProcessingStaging(
  env: AutomationEnv,
  objectStore: ObjectStore,
  bound: number,
): Effect.Effect<number, Error> {
  return Effect.gen(function* () {
    const stale = yield* withSystemTransactionEffect(env, (client) =>
      client
        .query<{ id: string; r2_key: string }>(
          `UPDATE asset_objects
           SET status = 'deleting', updated_at = now()
           WHERE id IN (
             SELECT object.id
             FROM asset_objects AS object
             WHERE object.kind IN ('staging', 'rendition', 'original')
               AND object.status IN ('superseded', 'deleting')
               AND (object.write_hold_until IS NULL OR object.write_hold_until <= now())
               AND (
                 object.kind <> 'original'
                 OR (
                   (
                     EXISTS (
                       SELECT 1
                       FROM asset_objects AS live
                       WHERE live.asset_id = object.asset_id
                         AND live.kind = 'original'
                         AND live.status = 'ready'
                     )
                     OR EXISTS (
                       SELECT 1
                       FROM assets AS failed_asset
                       WHERE failed_asset.id = object.asset_id
                         AND failed_asset.status = 'failed'
                     )
                   )
                   AND NOT EXISTS (
                     SELECT 1
                     FROM assets AS asset
                     WHERE asset.id = object.asset_id
                       AND asset.status = 'processing'
                   )
                   AND NOT EXISTS (
                     SELECT 1
                     FROM asset_renditions AS rendition
                     WHERE rendition.object_id = object.id
                   )
                 )
               )
             ORDER BY object.write_hold_until NULLS FIRST, object.updated_at, object.id
             LIMIT $1
           )
           RETURNING id, r2_key`,
          [bound],
        )
        .pipe(Effect.map((result) => result.rows)),
    ).pipe(Effect.mapError(asError));
    const cleanup = yield* deleteObjectsAndSettleEffect(env, objectStore, stale, {
      checkBeforeDelete: true,
    }).pipe(Effect.mapError(asError));
    return cleanup.deletedObjects;
  });
}
