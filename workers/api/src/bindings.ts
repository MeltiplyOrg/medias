import type { AccessClaims, JwtIdentity } from "@meltiply/auth";
import type { OAuthStateCoordinatorStub } from "@meltiply/contracts";
import { mailSenderConfiguration } from "@meltiply/domain/mail-content";
import type { ObjectStorageEnv } from "@meltiply/storage";
import { Context } from "effect";

import type { ResolvedActor } from "./actor-types";
import type { ApiWorkerEnv } from "./env";
import { createCloudflareMailSender, type MailSender } from "./mail";
import { oauthStateStub, type OAuthStateNamespace } from "./oauth-state-client";

export interface AutomationRelayStub {
  relayOutbox(): Promise<{
    claimed: number;
    dead: number;
    failed: number;
    published: number;
  }>;
  requestCommentsSync(organizationId: string, distributionId: string | null): Promise<number>;
}

interface SelfhostQueueStatus {
  readonly backlog_count: number;
  readonly dead_letter: boolean;
  readonly delayed_count: number;
  readonly max_attempts: number;
  readonly name: string;
  readonly oldest_message_at: string | null;
  readonly source_queue: string | null;
}

interface SelfhostRuntimeStatus {
  readonly checked_at: string;
  readonly dead_letters: readonly {
    readonly attempts: number;
    readonly created_at: string | null;
    readonly id: string;
    readonly queue: string;
  }[];
  readonly dispatcher: {
    readonly last_error_at: string | null;
    readonly last_run_at: string | null;
    readonly status: string;
  };
  readonly mail: { readonly configured: boolean };
  readonly processor: {
    readonly checked_at: string;
    readonly status: string;
  };
  readonly queues: readonly SelfhostQueueStatus[];
  readonly schedules: readonly {
    readonly cron: string;
    readonly delivered_at: string | null;
    readonly name: string;
    readonly outcome: string;
    readonly scheduled_at: string | null;
  }[];
}

export interface SelfhostRuntimeOperations {
  status(): Promise<SelfhostRuntimeStatus>;
  replayDeadLetter(
    queue: string,
    id: string,
    idempotencyKey: string,
  ): Promise<{ replayed: number }>;
}

export interface ApiPlatformBindings {
  ASSETS: R2Bucket;
  AUTOMATION: AutomationRelayStub;
  DB_AUTHENTICATED: Hyperdrive;
  DB_SYSTEM: Hyperdrive;
  MAIL: SendEmail;
  OAUTH_STATE: OAuthStateNamespace;
}

export type ApiRuntimeEnv = ApiWorkerEnv &
  Partial<ApiPlatformBindings> & { readonly SELFHOST_RUNTIME?: SelfhostRuntimeOperations };

export interface DatabaseBinding {
  readonly authenticated: Hyperdrive | undefined;
  readonly pooling: Pick<ApiWorkerEnv, "DATABASE_POOL_MODE" | "ENVIRONMENT">;
  readonly system: Hyperdrive | undefined;
}

export class Database extends Context.Service<Database, DatabaseBinding>()(
  "meltiply/api/Database",
) {}

export interface OAuthStateBinding {
  readonly bound: boolean;
  readonly stub: (routingKey: string) => OAuthStateCoordinatorStub;
}

export class OAuthState extends Context.Service<OAuthState, OAuthStateBinding>()(
  "meltiply/api/OAuthState",
) {}

export interface AutomationBinding {
  readonly relay: AutomationRelayStub | undefined;
}

export class Automation extends Context.Service<Automation, AutomationBinding>()(
  "meltiply/api/Automation",
) {}

export interface OutboundMailBinding {
  readonly bound: boolean;
  readonly identity: unknown;
  readonly sender: MailSender;
}

export class OutboundMail extends Context.Service<OutboundMail, OutboundMailBinding>()(
  "meltiply/api/OutboundMail",
) {}

export interface AssetBucketBinding {
  readonly bucket: R2Bucket | undefined;
}

export class AssetBucket extends Context.Service<AssetBucket, AssetBucketBinding>()(
  "meltiply/api/AssetBucket",
) {}

export type ApiBindingServices = AssetBucket | Automation | Database | OAuthState | OutboundMail;

export type ApiBindings = Context.Context<ApiBindingServices>;

export type ApiWorkerEnvironment = {
  Bindings: ApiRuntimeEnv;
  Variables: {
    actor: ResolvedActor | undefined;
    bindings: ApiBindings;
    identity: JwtIdentity;
    operator: AccessClaims;
    requestId: string;
    traceId: string;
    traceparent: string | undefined;
  };
};

export function apiBindings(env: ApiRuntimeEnv): ApiBindings {
  return Context.make(Database, {
    authenticated: env.DB_AUTHENTICATED,
    pooling: env,
    system: env.DB_SYSTEM,
  }).pipe(
    Context.add(OAuthState, {
      bound: Boolean(env.OAUTH_STATE),
      stub: (routingKey) => oauthStateStub(env.OAUTH_STATE, routingKey),
    }),
    Context.add(Automation, { relay: env.AUTOMATION }),
    Context.add(OutboundMail, {
      bound: Boolean(env.MAIL?.send),
      identity: env.MAIL,
      sender: createCloudflareMailSender(env.MAIL, mailSenderConfiguration(env)),
    }),
    Context.add(AssetBucket, { bucket: env.ASSETS }),
  );
}

export function objectStorageEnv(
  env: ObjectStorageEnv,
  { bucket }: AssetBucketBinding,
): ObjectStorageEnv {
  return bucket ? { ...env, ASSETS: bucket } : env;
}

export function hasConnectionString(binding: Hyperdrive | undefined): boolean {
  return Boolean(binding?.connectionString?.trim());
}
