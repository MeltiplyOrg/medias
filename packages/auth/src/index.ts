import type { DBAdapterInstance, GenericEndpointContext } from "better-auth";
import {
  createLocalJWKSet,
  createRemoteJWKSet,
  errors,
  jwtVerify,
  type JSONWebKeySet,
  type JWTVerifyGetKey,
} from "jose";
import type { Pool } from "pg";
import { z } from "zod";

import {
  authMailLinkExpirySeconds,
  mailLanguageFromHeaders,
  passwordResetMail,
  verificationMail,
} from "./auth-mail";
import { accessClaims, jwtClaims, type AccessClaims, type JwtIdentity } from "./claims";
import {
  deviceAuthorizationSettings,
  type BetterAuthDeviceAuthorizationConfig,
} from "./device-authorization";
import { impersonationHandoff } from "./impersonation-handoff";
import { clientChannelFor, type ClientChannel, type SessionProvenance } from "./session-channel";

export {
  accessClaims,
  bearerToken,
  jwtClaims,
  type AccessClaims,
  type JwtIdentity,
} from "./claims";
export type { BetterAuthDeviceAuthorizationConfig } from "./device-authorization";
export { mailLanguageFromHeaders, workspaceInvitationMail, type MailLanguage } from "./auth-mail";

const trailingSlashPattern = /\/$/;
const accessTeamHostnamePattern = /^[a-z0-9-]+\.cloudflareaccess\.com$/i;

/** Tenant claims resolved server-side from a verified identity and its Workspace membership. */
export interface SessionClaims {
  organizationId?: string;
  organizationRole?: string;
  subject: string;
  userId?: string;
}

interface AccessVerifierConfig {
  audience: string;
  teamDomain: string;
}

interface JwtVerifierConfig {
  audience: string;
  issuer: string;
}

export type JwtVerifier = (token: string) => Promise<JwtIdentity>;
export type AccessTokenVerifier = (token: string) => Promise<AccessClaims>;

function cloudflareAccessTeamDomain(value: string): string {
  const candidate = value.trim().replace(trailingSlashPattern, "");
  const parsed = URL.parse(candidate);
  if (
    parsed?.protocol !== "https:" ||
    parsed.username ||
    parsed.password ||
    parsed.pathname !== "/" ||
    parsed.search ||
    parsed.hash ||
    parsed.origin !== candidate ||
    !accessTeamHostnamePattern.test(parsed.hostname)
  ) {
    throw new TypeError("Access team domain must be a canonical HTTPS cloudflareaccess.com origin");
  }
  return parsed.origin;
}

export function createJwtVerifier(config: JwtVerifierConfig, getKey: JWTVerifyGetKey): JwtVerifier {
  const issuer = config.issuer.trim();
  const audience = config.audience.trim();
  if (!issuer || !audience) {
    throw new TypeError("JWT issuer and audience are required");
  }
  return async (token) => {
    const { payload } = await jwtVerify(token, getKey, { audience, issuer });
    return jwtClaims(payload);
  };
}

export type { JSONWebKeySet };

const jwksSchema = z.object({
  keys: z.array(z.looseObject({ kty: z.string().min(1) })).min(1),
});

export async function parseJsonWebKeySetResponse(response: Response): Promise<JSONWebKeySet> {
  if (!response.ok) {
    throw new Error(`Better Auth JWKS request failed with status ${response.status}`);
  }
  const parsed = jwksSchema.safeParse(await response.json());
  if (!parsed.success) {
    throw new TypeError("JWKS payload must contain at least one JWK");
  }
  return parsed.data;
}

export async function verifyLocalJwksJwt(
  config: JwtVerifierConfig,
  jwks: JSONWebKeySet,
  token: string,
): Promise<
  | { readonly identity: JwtIdentity; readonly status: "verified" }
  | { readonly error: Error; readonly status: "key_not_found" }
> {
  try {
    const identity = await createJwtVerifier(config, createLocalJWKSet(jwks))(token);
    return { identity, status: "verified" };
  } catch (error) {
    if (error instanceof errors.JWKSNoMatchingKey) {
      return { error, status: "key_not_found" };
    }
    throw error;
  }
}

export function createRemoteJwtVerifier(config: JwtVerifierConfig, jwksUrl: URL): JwtVerifier {
  return createJwtVerifier(config, createRemoteJWKSet(jwksUrl));
}

/** Verifies Access assertions against the team's `/cdn-cgi/access/certs` keys unless `getKey` is given. */
export function createCloudflareAccessTokenVerifier(
  config: AccessVerifierConfig,
  getKey?: JWTVerifyGetKey,
): AccessTokenVerifier {
  const issuer = cloudflareAccessTeamDomain(config.teamDomain);
  const audience = config.audience.trim();
  if (!audience) {
    throw new TypeError("Access audience is required");
  }
  const keys = getKey ?? createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`));
  return async (token) => {
    const { payload } = await jwtVerify(token, keys, { audience, issuer });
    return accessClaims(payload);
  };
}

/** Database handed to Better Auth: the PostgreSQL pool in deployments, an adapter instance in tests. */
export type BetterAuthDatabase = Pool | DBAdapterInstance;

export interface BetterAuthConfig {
  baseURL?: string;
  database: BetterAuthDatabase;
  deviceAuthorization?: BetterAuthDeviceAuthorizationConfig;
  email?: BetterAuthEmailConfig;
  /** Returning false blocks session creation for a suspended account. */
  isAccountActive?: (userId: string) => Promise<boolean>;
  jwt?: {
    audience?: string;
    issuer?: string;
  };
  /** Caller-decided policy, never inferred from whether `email` delivery is configured. */
  requireEmailVerification: boolean;
  secret: string;
  trustedOrigins?: string[];
}

/** Provider-neutral sender for verification and password-reset mail; the receipt is ignored. */
export interface BetterAuthEmailConfig {
  send: (message: {
    html: string;
    subject: string;
    text: string;
    to: string;
  }) => Promise<object | void>;
}

/** Better Auth surface the API depends on. Session lookups expose identifiers only, never secrets. */
export interface BetterAuthInstance {
  handler: (request: Request) => Promise<Response>;
  /** Resolves the request's session without extending it. */
  getSession: (headers: Headers) => Promise<{
    session: { id: string; impersonatedBy?: string | null };
    user: { id: string };
  } | null>;
}

const sessionProvenanceByContext = new WeakMap<object, SessionProvenance>();

async function retainSessionProvenance(context: GenericEndpointContext | null): Promise<void> {
  const current = context?.context.session;
  if (!context || !current) return;
  const stored = await context.context.adapter.findOne<SessionProvenance>({
    model: "session",
    where: [{ field: "id", value: current.session.id }],
  });
  if (!stored || stored.userId !== current.user.id) return;
  sessionProvenanceByContext.set(context.context, {
    clientChannel: stored.clientChannel,
    userId: stored.userId,
  });
}

function sessionClientChannel(
  context: GenericEndpointContext | null,
  userId: string,
): ClientChannel {
  const provenanceForContext = context
    ? sessionProvenanceByContext.get(context.context)
    : undefined;
  return clientChannelFor(context?.path, provenanceForContext, userId);
}

function authMail(email: BetterAuthEmailConfig) {
  return {
    sendResetPassword: async (
      { url, user }: { url: string | URL; user: { email: string } },
      request?: Request,
    ) => {
      await email.send(
        passwordResetMail(String(url), user.email, mailLanguageFromHeaders(request?.headers)),
      );
    },
    sendVerificationEmail: async (
      {
        url,
        user,
      }: {
        url: string | URL;
        user: { email: string };
      },
      request?: Request,
    ) => {
      await email.send(
        verificationMail(String(url), user.email, mailLanguageFromHeaders(request?.headers)),
      );
    },
  };
}

/**
 * Builds the Better Auth instance. JWTs carry the database session id (`sid`), never its secret,
 * and the API checks that session on every protected call, so cookie caching stays off and
 * revocation is immediate. Session `clientChannel` comes only from the issuing endpoint or the
 * authenticated predecessor session, never from request input. The `bearer` plugin accepts the CLI
 * session credential on `/api/auth/*` only; `/api/v1` accepts only the short-lived JWT.
 */
export async function createBetterAuth(config: BetterAuthConfig): Promise<BetterAuthInstance> {
  const { APIError, betterAuth } = await import("better-auth");
  const { admin, bearer, deviceAuthorization, jwt, twoFactor } =
    await import("better-auth/plugins");
  const device = deviceAuthorizationSettings(config.deviceAuthorization, config.baseURL);
  const mail = config.email ? authMail(config.email) : undefined;
  const instance = betterAuth({
    baseURL: config.baseURL,
    database: config.database,
    appName: "Medias",
    logger: { disabled: true },
    rateLimit: { enabled: false },
    databaseHooks: {
      account: {
        update: {
          before: async (account, context) => {
            if (account.password !== undefined) await retainSessionProvenance(context);
          },
        },
      },
      user: {
        update: {
          before: async (user, context) => {
            if (
              "twoFactorEnabled" in user ||
              user.emailVerified !== undefined ||
              user.email !== undefined
            ) {
              await retainSessionProvenance(context);
            }
          },
        },
      },
      session: {
        create: {
          before: async (session, context) => {
            if (config.isAccountActive && !(await config.isAccountActive(session.userId))) {
              throw new APIError("FORBIDDEN", {
                code: "ACCOUNT_SUSPENDED",
                message:
                  "This account is suspended. Contact a workspace administrator to restore access.",
              });
            }
            return {
              data: { ...session, clientChannel: sessionClientChannel(context, session.userId) },
            };
          },
        },
      },
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: config.requireEmailVerification,
      resetPasswordTokenExpiresIn: authMailLinkExpirySeconds,
      revokeSessionsOnPasswordReset: true,
      ...(mail ? { sendResetPassword: mail.sendResetPassword } : {}),
    },
    ...(mail
      ? {
          emailVerification: {
            autoSignInAfterVerification: true,
            expiresIn: authMailLinkExpirySeconds,
            sendOnSignUp: true,
            sendVerificationEmail: mail.sendVerificationEmail,
          },
        }
      : {}),
    plugins: [
      // Platform-wide admin surface. Reachability is host-gated by the API
      // worker's auth handler (operator hostname + Cloudflare Access only);
      // workspace roles never confer the "admin" user role this plugin checks.
      admin({
        adminRoles: ["admin"],
        defaultRole: "user",
        impersonationSessionDuration: 1800,
      }),
      await impersonationHandoff(),
      bearer(),
      jwt({
        jwt: {
          ...(config.jwt?.audience ? { audience: config.jwt.audience } : {}),
          definePayload: ({ user, session }) => ({
            email: user.email,
            name: user.name,
            sid: session.id,
          }),
          expirationTime: "15m",
          ...(config.jwt?.issuer ? { issuer: config.jwt.issuer } : {}),
        },
        sessionCookieCache: false,
      }),
      twoFactor({
        issuer: "Medias",
        trustDeviceMaxAge: 0,
        backupCodeOptions: { storeBackupCodes: "encrypted" },
      }),
      ...(device
        ? [
            deviceAuthorization({
              expiresIn: device.expiresIn,
              interval: device.interval,
              userCodeLength: 6,
              validateClient: (clientId: string) => clientId === device.clientId,
              verificationUri: device.verificationUri,
            }),
          ]
        : []),
    ],
    secret: config.secret,
    session: {
      additionalFields: {
        clientChannel: {
          type: ["web", "cli", "unknown"],
          defaultValue: "unknown",
          input: false,
          returned: false,
          required: true,
        },
      },
      cookieCache: { enabled: false },
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
    },
    trustedOrigins: config.trustedOrigins,
  });
  return {
    handler: (request) => instance.handler(request),
    getSession: async (headers) => {
      const resolved = await instance.api.getSession({ headers, query: { disableRefresh: true } });
      if (!resolved?.session?.id || !resolved.user?.id) return null;
      return {
        session: { id: resolved.session.id, impersonatedBy: resolved.session.impersonatedBy },
        user: { id: resolved.user.id },
      };
    },
  };
}
