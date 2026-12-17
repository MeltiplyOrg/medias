import { databaseOf } from "../test-support/bindings";
import { integrationDatabaseUrl } from "../../../scripts/lib/integration-database";
import { createHmac } from "node:crypto";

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
import { createJwtVerifier, jwtClaims, type JwtIdentity } from "@medias/auth";

import { activeIdentity } from "../src/auth-policy";
import { createApiApp } from "../src/app";
import { betterAuthFor } from "../src/better-auth";
import { CoreApiError } from "../src/api-errors";
import { systemPoolFor } from "../src/database";
import { apiBindings, type ApiRuntimeEnv } from "../src/bindings";
import { applicationOrigin } from "../src/env";
import { logRecords } from "./log-records";

function authFor(env: ApiRuntimeEnv) {
  return betterAuthFor(env, apiBindings(env));
}

function identityFor(env: ApiRuntimeEnv, identity: Parameters<typeof activeIdentity>[2]) {
  return activeIdentity(env, databaseOf(env), identity);
}

const authenticatedConnectionString = process.env.MEDIAS_DATABASE_TEST_URL;
if (!authenticatedConnectionString) {
  throw new Error("MEDIAS_DATABASE_TEST_URL is required for PostgreSQL integration suites");
}

const systemConnectionString = integrationDatabaseUrl(
  process.env.MEDIAS_DATABASE_TEST_URL,
  "system",
);

const authOrigin = "https://auth.test";
const appOrigin = "https://app.test";
const seedPassword = "MediasLocal1!";
const seedPasswordHash =
  "0a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d:7f2d1585d3f33e085ce8ec2274f46355b500fa65dee3a0577d696a4077ad2f1bd73e97052d04d85d2730471a05400c0b7549d8d62c7f400952f01b7b7cf0a806";
const authSecret = "medias-local-auth-secret-32-chars-long";
const seededProfileId = "c0000000-0000-4000-8000-000000000001";
const gammaAuthUserId = "auth_user_local_gamma";
const gammaEmail = "gamma@medias.local";
const deltaAuthUserId = "auth_user_local_delta";
const deltaEmail = "delta@medias.local";

const suspendedAuthUserId = "auth_user_device_suspended";
const suspendedEmail = "device-suspended@medias.local";
const suspendedInternalUserId = "10000000-0000-4000-8000-00000000d001";
const rateLimitAuthUserId = "auth_user_device_rate_limit";
const rateLimitEmail = "device-rate-limit@medias.local";
const rateLimitInternalUserId = "10000000-0000-4000-8000-00000000d002";
const twoFactorAuthUserId = "auth_user_device_two_factor";
const twoFactorEmail = "device-two-factor@medias.local";
const twoFactorInternalUserId = "10000000-0000-4000-8000-00000000d003";
const unverifiedAuthUserId = "auth_user_device_unverified";
const unverifiedEmail = "device-unverified@medias.local";
const unverifiedInternalUserId = "10000000-0000-4000-8000-00000000d004";
const securityAuthUserId = "auth_user_device_security";
const securityEmail = "device-security@medias.local";
const securityInternalUserId = "10000000-0000-4000-8000-00000000d005";

const sharedOrganizationId = "20000000-0000-4000-8000-000000000005";
const dedicatedPassword = seedPassword;

const dedicatedAccounts = [
  { authUserId: suspendedAuthUserId, email: suspendedEmail, internalId: suspendedInternalUserId },
  { authUserId: rateLimitAuthUserId, email: rateLimitEmail, internalId: rateLimitInternalUserId },
  { authUserId: twoFactorAuthUserId, email: twoFactorEmail, internalId: twoFactorInternalUserId },
  {
    authUserId: unverifiedAuthUserId,
    email: unverifiedEmail,
    internalId: unverifiedInternalUserId,
  },
  { authUserId: securityAuthUserId, email: securityEmail, internalId: securityInternalUserId },
] as const;

const trackedAuthUserIds = [
  "auth_user_local_alpha",
  "auth_user_local_beta",
  gammaAuthUserId,
  deltaAuthUserId,
  "auth_user_local_epsilon",
  ...dedicatedAccounts.map((account) => account.authUserId),
];

const env = {
  ALLOWED_ORIGINS: appOrigin,
  APP_URL: authOrigin,
  AUTH_SETUP_SECRET: `${crypto.randomUUID()}${crypto.randomUUID()}`,
  AUTOMATION: {
    relayOutbox: async () => ({ claimed: 0, dead: 0, failed: 0, published: 0 }),
    requestCommentsSync: async () => 0,
  },
  BETTER_AUTH_SECRET: authSecret,
  DB_AUTHENTICATED: { connectionString: authenticatedConnectionString } as Hyperdrive,
  DB_SYSTEM: { connectionString: systemConnectionString } as Hyperdrive,
  ENVIRONMENT: "test",
  TOKEN_ENCRYPTION_KEY: "0123456789abcdef0123456789abcdef",
  VERSION: "1.0.0-target.0",
} satisfies ApiRuntimeEnv;

const verifiedMailBinding: SendEmail = {
  send: async () => ({ messageId: "device-verification-test" }),
};
const verificationOrigin = "https://auth.test";
const verificationAppOrigin = "https://app.test";
const verificationEnv = {
  ...env,
  ALLOWED_ORIGINS: verificationAppOrigin,
  APP_URL: verificationOrigin,
  ENVIRONMENT: "staging",
  MAIL: verifiedMailBinding,
  MAIL_FROM_ADDRESS: "no-reply@medias.test",
  MAIL_FROM_NAME: "Medias Test",
} satisfies ApiRuntimeEnv;
const verificationApp = createApiApp();

let localJwtVerifier: ((token: string) => Promise<JwtIdentity>) | undefined;

async function jwtVerifier(): Promise<(token: string) => Promise<JwtIdentity>> {
  if (localJwtVerifier) return localJwtVerifier;
  const auth = await authFor(env);
  const published = recordOf(
    await (await auth.handler(new Request(`${authOrigin}/api/auth/jwks`))).json(),
  );
  if (!Array.isArray(published.keys)) throw new Error("Expected published verification keys");
  const publicKey = recordOf(published.keys[0]);
  if (publicKey.kty !== "OKP" || publicKey.crv !== "Ed25519" || typeof publicKey.x !== "string")
    throw new Error("Unexpected auth signing algorithm");
  const key = await crypto.subtle.importKey(
    "jwk",
    { kty: publicKey.kty, crv: publicKey.crv, x: publicKey.x },
    { name: "Ed25519" },
    false,
    ["verify"],
  );
  localJwtVerifier = createJwtVerifier(
    { audience: authOrigin, issuer: authOrigin },
    async () => key,
  );
  return localJwtVerifier;
}

const app = createApiApp({
  verifyJwtToken: async (requestEnv, token) => {
    let identity: JwtIdentity;
    try {
      identity = await (await jwtVerifier())(token);
    } catch {
      throw new CoreApiError(401, "authentication_required", "Authentication is required.");
    }
    return identityFor(requestEnv, identity);
  },
});

function recordOf(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`expected JSON object, received ${typeof value}`);
  }
  return value as Record<string, unknown>;
}

function stringField(value: Record<string, unknown>, key: string): string {
  const field = value[key];
  if (typeof field !== "string") throw new Error(`expected string ${key}`);
  return field;
}

function numberField(value: Record<string, unknown>, key: string): number {
  const field = value[key];
  if (typeof field !== "number" || !Number.isFinite(field))
    throw new Error(`expected number ${key}`);
  return field;
}

function sessionCookiePair(response: Response): string {
  const header = response.headers.getSetCookie().find((entry) => entry.includes("session_token="));
  if (!header) throw new Error("response must set the session cookie");
  return header.split(";")[0]!;
}

function cookieHeaderFor(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((entry) => entry.split(";")[0]!)
    .filter(Boolean)
    .join("; ");
}

function authRequest(path: string, init: RequestInit = {}, host = authOrigin): Promise<Response> {
  return Promise.resolve(app.request(`${host}${path}`, init, env));
}

function authPostJson(
  path: string,
  body: Record<string, unknown>,
  options: { cookie?: string; ip?: string; origin?: string | null } = {},
): Promise<Response> {
  const headers = {
    "CF-Connecting-IP": options.ip ?? randomIp(),
    "Content-Type": "application/json",
    ...(options.cookie ? { Cookie: options.cookie } : {}),
    ...(options.origin !== null ? { Origin: options.origin ?? appOrigin } : {}),
  };
  return authRequest(path, { body: JSON.stringify(body), headers, method: "POST" });
}

function randomIp(): string {
  return `2001:db8:${crypto.randomUUID().slice(0, 4)}::${Math.floor(Math.random() * 0xffff)}`;
}

function verificationPostJson(
  path: string,
  body: Record<string, unknown>,
  options: { cookie?: string; ip?: string } = {},
): Promise<Response> {
  const headers = {
    "CF-Connecting-IP": options.ip ?? randomIp(),
    "Content-Type": "application/json",
    Origin: verificationAppOrigin,
    ...(options.cookie ? { Cookie: options.cookie } : {}),
  };
  return Promise.resolve(
    verificationApp.request(
      `${verificationOrigin}${path}`,
      { body: JSON.stringify(body), headers, method: "POST" },
      verificationEnv,
    ),
  );
}

function totpCode(uri: string): string {
  const secret = new URL(uri).searchParams.get("secret");
  if (!secret) throw new Error("Expected an authenticator enrollment secret");
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const character of secret.toUpperCase().replace(/=+$/, "")) {
    bits += alphabet.indexOf(character).toString(2).padStart(5, "0");
  }
  const key = Buffer.from(bits.match(/.{8}/g)?.map((byte) => Number.parseInt(byte, 2)) ?? []);
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const digest = createHmac("sha1", key).update(counter).digest();
  const offset = digest[digest.length - 1]! & 15;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

async function signIn(
  email: string,
  ip = randomIp(),
): Promise<{ cookie: string; userId: string; response: Response }> {
  const response = await authPostJson(
    "/api/auth/sign-in/email",
    { email, password: seedPassword },
    { ip },
  );
  expect(response.status, "fixture sign-in").toBe(200);
  const body = recordOf(await response.json());
  const user = recordOf(body.user);
  return {
    cookie: sessionCookiePair(response),
    response,
    userId: stringField(user, "id"),
  };
}

async function issueDeviceCode(
  options: {
    body?: Record<string, unknown>;
    clientId?: string;
    host?: string;
    ip?: string;
    origin?: string | null;
  } = {},
): Promise<{ body: Record<string, unknown>; response: Response }> {
  const response = await authPostJson(
    "/api/auth/device/code",
    {
      client_id: options.clientId ?? "medias-cli",
      ...options.body,
    },
    {
      ip: options.ip,
      origin: options.origin === undefined ? authOrigin : options.origin,
    },
  );
  return { body: response.ok ? recordOf(await response.json()) : {}, response };
}

function verifyDeviceCode(cookie: string | undefined, userCode: string, ip = randomIp()) {
  const headers = {
    "CF-Connecting-IP": ip,
    ...(cookie ? { Cookie: cookie } : {}),
  };
  return authRequest(`/api/auth/device?user_code=${encodeURIComponent(userCode)}`, { headers });
}

function decideDeviceCode(
  cookie: string | undefined,
  decision: "approve" | "deny",
  userCode: string,
  ip = randomIp(),
) {
  return authPostJson(
    `/api/auth/device/${decision}`,
    { userCode },
    { cookie, ip, origin: appOrigin },
  );
}

function redeemDeviceCode(
  deviceCode: string,
  options: { clientId?: string; ip?: string } = {},
): Promise<Response> {
  return authPostJson(
    "/api/auth/device/token",
    {
      client_id: options.clientId ?? "medias-cli",
      device_code: deviceCode,
      grant_type: "urn:ietf:params:oauth:grant-type:device_code",
    },
    { ip: options.ip, origin: authOrigin },
  );
}

async function deviceError(response: Response): Promise<{ error: string; description: string }> {
  const body = recordOf(await response.json());
  return {
    description: stringField(body, "error_description"),
    error: stringField(body, "error"),
  };
}

function getSessionWithBearer(token: string, ip = randomIp()): Promise<Response> {
  return authRequest("/api/auth/get-session", {
    headers: { Authorization: `Bearer ${token}`, "CF-Connecting-IP": ip },
  });
}

function getSessionWithCookie(cookie: string): Promise<Response> {
  return authRequest("/api/auth/get-session", {
    headers: { Cookie: cookie, "CF-Connecting-IP": randomIp() },
  });
}

function signOutWithBearer(token: string, ip = randomIp()): Promise<Response> {
  return Promise.resolve(
    app.request(
      `${authOrigin}/api/auth/sign-out`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          "CF-Connecting-IP": ip,
          Origin: appOrigin,
        },
        method: "POST",
      },
      env,
    ),
  );
}

function tenantRequest(
  path: string,
  authorization: string,
  init: { body?: string; headers?: Record<string, string>; method?: string } = {},
  requestEnv: ApiRuntimeEnv = env,
): Promise<Response> {
  return Promise.resolve(
    app.request(
      path,
      {
        body: init.body,
        headers: {
          Authorization: authorization,
          "CF-Connecting-IP": randomIp(),
          "Content-Type": "application/json",
          Origin: appOrigin,
          ...init.headers,
        },
        method: init.method ?? "GET",
      },
      requestEnv,
    ),
  );
}

async function createDedicatedAccount(input: {
  authUserId: string;
  email: string;
  internalId: string;
  emailVerified?: boolean;
  role?: "admin" | "editor" | "viewer";
}): Promise<void> {
  const pool = systemPoolFor(databaseOf(env));
  await pool.query(
    `INSERT INTO "user" (id, name, email, "emailVerified", "twoFactorEnabled")
     VALUES ($1, $2, $3, $4, FALSE)
     ON CONFLICT (id) DO UPDATE
     SET name = EXCLUDED.name,
         email = EXCLUDED.email,
         "emailVerified" = EXCLUDED."emailVerified",
         "twoFactorEnabled" = FALSE`,
    [input.authUserId, "Device Fixture", input.email, input.emailVerified ?? true],
  );
  await pool.query(
    `INSERT INTO "account" (id, "accountId", "providerId", "userId", password)
     VALUES ($1, $2, 'credential', $3, $4)
     ON CONFLICT (id) DO UPDATE
     SET password = EXCLUDED.password, "updatedAt" = now()`,
    [`${input.authUserId}_account`, input.authUserId, input.authUserId, seedPasswordHash],
  );
  await pool.query(
    `INSERT INTO users (id, auth_user_id, email, display_name, installation_owner, suspended_at, suspension_reason)
     VALUES ($1, $2, $3, 'Device Fixture', FALSE, NULL, NULL)
     ON CONFLICT (id) DO UPDATE
     SET auth_user_id = EXCLUDED.auth_user_id,
         email = EXCLUDED.email,
         suspended_at = NULL,
         suspension_reason = NULL`,
    [input.internalId, input.authUserId, input.email],
  );
  await pool.query(
    `INSERT INTO org_members (id, org_id, user_id, role)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (org_id, user_id) DO UPDATE SET role = EXCLUDED.role`,
    [crypto.randomUUID(), sharedOrganizationId, input.internalId, input.role ?? "editor"],
  );
  await pool.query(`DELETE FROM "session" WHERE "userId" = $1`, [input.authUserId]);
  await pool.query(`DELETE FROM "twoFactor" WHERE "userId" = $1`, [input.authUserId]);
}

async function deleteDedicatedAccount(authUserId: string): Promise<void> {
  const pool = systemPoolFor(databaseOf(env));
  await pool.query(`DELETE FROM users WHERE auth_user_id = $1`, [authUserId]);
  await pool.query(`DELETE FROM "user" WHERE id = $1`, [authUserId]);
}

let priorSessionIds: string[] = [];

async function trackedSessionIds(): Promise<string[]> {
  const result = await systemPoolFor(databaseOf(env)).query<{ id: string }>(
    `SELECT id FROM "session" WHERE "userId" = ANY($1::text[])`,
    [trackedAuthUserIds],
  );
  return result.rows.map((row) => row.id);
}

async function advanceTokenPollingWindow(): Promise<void> {
  await systemPoolFor(databaseOf(env)).query(
    `DELETE FROM auth_rate_limits WHERE action = 'device-token'`,
  );
}

beforeAll(async () => {
  const url = new URL(systemConnectionString);
  if (url.hostname !== "127.0.0.1" || url.pathname !== "/medias")
    throw new Error("Device auth tests require the isolated local database.");
  for (const account of dedicatedAccounts) {
    await createDedicatedAccount(account);
  }
});

beforeEach(async () => {
  const pool = systemPoolFor(databaseOf(env));
  const present = await pool.query<{ present: boolean }>(
    `SELECT to_regclass('public."deviceCode"') IS NOT NULL AS present`,
  );
  if (present.rows[0]?.present) await pool.query(`DELETE FROM "deviceCode"`);
  await pool.query(`DELETE FROM auth_rate_limits`);
  await pool.query(
    `UPDATE users SET suspended_at = NULL, suspension_reason = NULL
    WHERE id = ANY($1::uuid[])`,
    [
      [
        suspendedInternalUserId,
        rateLimitInternalUserId,
        twoFactorInternalUserId,
        unverifiedInternalUserId,
        securityInternalUserId,
      ],
    ],
  );
  await pool.query(
    `UPDATE "user" SET "emailVerified" = TRUE, "twoFactorEnabled" = FALSE
     WHERE id = ANY($1::text[])`,
    [dedicatedAccounts.map((account) => account.authUserId)],
  );
  await pool.query(
    `UPDATE "account" SET password = $2, "updatedAt" = now()
     WHERE "userId" = ANY($1::text[])`,
    [dedicatedAccounts.map((account) => account.authUserId), seedPasswordHash],
  );
  await pool.query(`DELETE FROM "twoFactor" WHERE "userId" = ANY($1::text[])`, [
    dedicatedAccounts.map((account) => account.authUserId),
  ]);
  await pool.query(`DELETE FROM "session" WHERE "userId" = ANY($1::text[])`, [
    dedicatedAccounts.map((account) => account.authUserId),
  ]);
  priorSessionIds = await trackedSessionIds();
});

afterEach(async () => {
  vi.restoreAllMocks();
  const pool = systemPoolFor(databaseOf(env));
  await pool.query(
    `DELETE FROM "session"
     WHERE "userId" = ANY($1::text[])
       AND NOT (id = ANY($2::text[]))`,
    [trackedAuthUserIds, priorSessionIds],
  );
  await pool.query(
    `UPDATE users SET suspended_at = NULL, suspension_reason = NULL
    WHERE id = ANY($1::uuid[])`,
    [
      [
        suspendedInternalUserId,
        rateLimitInternalUserId,
        twoFactorInternalUserId,
        unverifiedInternalUserId,
        securityInternalUserId,
      ],
    ],
  );
});

afterAll(async () => {
  for (const account of dedicatedAccounts) {
    await deleteDedicatedAccount(account.authUserId);
  }
});

describe("personal API keys", () => {
  const path = "/api/v1/api-keys";
  const pool = systemPoolFor(databaseOf(env));
  async function web(email = securityEmail) {
    const browser = await signIn(email);
    const response = await getSessionWithCookie(browser.cookie);
    const jwt = response.headers.get("set-auth-jwt");
    expect(jwt).toBeTruthy();
    return `Bearer ${jwt}`;
  }
  type IssueApiKeyInput = {
    current_password?: string;
    expires_at?: string;
    name?: string;
    permissions?: readonly string[];
  };
  function issue(jwt: string, input: IssueApiKeyInput = {}) {
    return tenantRequest(path, jwt, {
      method: "POST",
      body: JSON.stringify({
        name: "  automation  ",
        current_password: seedPassword,
        permissions: ["content:read"],
        ...input,
      }),
    });
  }
  async function create(jwt: string, input: IssueApiKeyInput = {}) {
    const response = await issue(jwt, input);
    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = recordOf(await response.json());
    const key = recordOf(body.key);
    expect(key.name).toBe("automation");
    const id = stringField(key, "id");
    const secret = stringField(body, "secret");
    expect(secret.startsWith("mlt_key_" + id)).toBe(true);
    return { id, secret, authorization: "Bearer " + secret };
  }
  afterEach(async () => {
    await pool.query("DELETE FROM member_api_keys WHERE user_id = ANY($1::uuid[])", [
      [securityInternalUserId, unverifiedInternalUserId],
    ]);
    await pool.query(
      "DELETE FROM auth_rate_limits WHERE action = 'api-key-issue' AND subject = $1",
      [securityInternalUserId],
    );
    await pool.query(`UPDATE "user" SET banned = FALSE WHERE id = $1`, [securityAuthUserId]);
    await createDedicatedAccount({
      authUserId: securityAuthUserId,
      email: securityEmail,
      internalId: securityInternalUserId,
    });
    await pool.query("UPDATE org_members SET role = 'editor' WHERE user_id = $1", [
      securityInternalUserId,
    ]);
  });

  it("uses a session and current password once, then scopes, attributes and revokes independently", async () => {
    const info = vi.spyOn(console, "info");
    const jwt = await web();
    expect((await issue(jwt, { current_password: "invalid" })).status).toBe(403);
    expect((await issue(jwt, { permissions: ["channel:manage"] })).status).toBe(403);
    for (const permissions of [
      [],
      ["*"],
      ["installation:manage"],
      ["content:read", "content:read"],
    ]) {
      expect((await issue(jwt, { permissions })).status).toBe(422);
    }
    const { authorization, secret, id } = await create(jwt);
    const revokePath = path + "/" + id;
    const other = await web(rateLimitEmail);
    expect((await tenantRequest(revokePath, other, { method: "DELETE" })).status).toBe(404);
    expect(await (await tenantRequest(path, other)).text()).not.toContain(id);
    expect((await tenantRequest(path, authorization)).status).toBe(403);
    expect((await issue(authorization)).status).toBe(403);
    expect((await tenantRequest(revokePath, authorization, { method: "DELETE" })).status).toBe(403);
    expect((await getSessionWithBearer(secret)).status).toBe(401);
    const spoof = {
      "X-Request-ID": crypto.randomUUID(),
      "X-Client-Channel": "web",
      "User-Agent": "melti-cli",
      "X-Actor-ID": rateLimitInternalUserId,
    };
    const posts = "/api/v1/posts";
    expect((await tenantRequest(posts, authorization, { headers: spoof })).status).toBe(200);
    expect(logRecords(info)).toContainEqual(
      expect.objectContaining({
        request_id: spoof["X-Request-ID"],
        context: expect.objectContaining({
          actor_id: securityInternalUserId,
          credential_id: id,
          client_channel: "api",
          auth_method: "api_key",
        }),
      }),
    );
    for (const route of [
      posts,
      "/api/v1/queues",
      "/api/v1/asset-upload-sessions/00000000-0000-4000-8000-000000000001",
      "/api/v1/platforms/youtube/connect",
      "/api/v1/installation",
    ]) {
      const response = await tenantRequest(route, authorization, {
        method: route === posts || route.endsWith("/queues") ? "POST" : "GET",
      });
      expect(response.status).toBe(403);
      expect(await response.text()).toContain("insufficient_api_key_scope");
    }
    const invalid = await tenantRequest(posts, "Bearer mlt_key_" + id + "." + "0".repeat(64));
    expect(invalid.status).toBe(401);
    for (let i = 0; i < 2; i++)
      expect((await tenantRequest(revokePath, jwt, { method: "DELETE" })).status).toBe(204);
    const requestId = crypto.randomUUID();
    expect(
      (await tenantRequest(posts, authorization, { headers: { "X-Request-ID": requestId } }))
        .status,
    ).toBe(401);
    expect(
      logRecords(info).find((record) => record.request_id === requestId)?.context,
    ).toMatchObject({ client_channel: "unknown", auth_method: "unknown" });
    const list = await (await tenantRequest(path, jwt)).text();
    expect(list).toContain(id);
    expect(list).toContain("revoked");
    const audit = await pool.query("SELECT * FROM workspace_audit_entries WHERE target_id = $1", [
      id,
    ]);
    expect(audit.rows).toHaveLength(2);
    const stored = await pool.query("SELECT * FROM member_api_keys WHERE id = $1", [id]);
    const captured = JSON.stringify([list, audit.rows, logRecords(info)]);
    expect(captured).not.toContain(stored.rows[0]?.digest);
    for (const sensitive of [secret, seedPassword])
      expect(captured + JSON.stringify(stored.rows)).not.toContain(sensitive);
  });

  it("keeps even an owner's key out of installation and Operator operations", async () => {
    const jwt = await web("alpha@medias.local");
    expect((await issue(jwt, { permissions: ["member:assign-admin"] })).status).toBe(422);
    const key = await create(jwt, { permissions: ["member:manage", "content:write"] });
    try {
      const transfer = await tenantRequest(
        "/api/v1/installation/ownership-transfer",
        key.authorization,
        { method: "POST" },
      );
      expect(transfer.status).toBe(403);
      expect(await transfer.text()).toContain("insufficient_api_key_scope");
      expect((await tenantRequest("/operator/v1/users", key.authorization)).status).toBe(403);
      expect(
        (
          await tenantRequest("/api/v1/users/me", key.authorization, {
            headers: { "X-Workspace-ID": crypto.randomUUID() },
          })
        ).status,
      ).toBe(403);
      expect((await tenantRequest("/api/v1/users/me", key.authorization)).status).toBe(200);
      expect(
        (await tenantRequest("/api/v1/queues", key.authorization, { method: "POST" })).status,
      ).toBe(403);
      const removal = await tenantRequest(
        "/api/v1/queues/" + crypto.randomUUID() + "/posts/" + crypto.randomUUID(),
        key.authorization,
        {
          method: "DELETE",
          headers: { "Idempotency-Key": crypto.randomUUID() },
          body: JSON.stringify({ brand_profile_id: crypto.randomUUID() }),
        },
      );
      expect(removal.status).toBe(404);
    } finally {
      await pool.query("DELETE FROM member_api_keys WHERE id=$1", [key.id]);
    }
  });

  it("rejects invalid expirations, clamps bounded 365-day clock skew, and removes credential material on account deletion", async () => {
    const jwt = await web();
    for (const expires_at of [
      new Date().toISOString(),
      new Date(Date.now() + 366 * 86400000).toISOString(),
    ]) {
      expect((await issue(jwt, { expires_at })).status).toBe(422);
    }
    const skewed = await issue(jwt, {
      expires_at: new Date(Date.now() + 365 * 86400000 + 30_000).toISOString(),
    });
    expect(skewed.status).toBe(201);
    const skewedBody = recordOf(await skewed.json());
    const skewedKey = recordOf(skewedBody.key);
    expect(
      Date.parse(stringField(skewedKey, "expires_at")) -
        Date.parse(stringField(skewedKey, "created_at")),
    ).toBeLessThanOrEqual(365 * 86400000);
    const key = await create(jwt);
    await deleteDedicatedAccount(securityAuthUserId);
    expect((await tenantRequest("/api/v1/users/me", key.authorization)).status).toBe(401);
    expect(
      (await pool.query("SELECT id FROM member_api_keys WHERE id=$1", [key.id])).rows,
    ).toHaveLength(0);
    expect(
      (await pool.query("SELECT action FROM workspace_audit_entries WHERE target_id=$1", [key.id]))
        .rows,
    ).toHaveLength(1);
  });

  it("limits grants to current membership and never restores removed keys", async () => {
    const jwt = await web();
    const { authorization } = await create(jwt, { permissions: ["content:read", "content:write"] });
    const posts = "/api/v1/posts";
    await pool.query("UPDATE org_members SET role='viewer' WHERE user_id=$1", [
      securityInternalUserId,
    ]);
    expect((await tenantRequest(posts, authorization, { method: "POST" })).status).toBe(403);
    expect((await issue(jwt, { permissions: ["content:write"] })).status).toBe(403);
    const viewer = await create(jwt);
    await pool.query("UPDATE org_members SET role='admin' WHERE user_id=$1", [
      securityInternalUserId,
    ]);
    expect((await tenantRequest(posts, viewer.authorization, { method: "POST" })).status).toBe(403);
    const admin = await create(jwt, { permissions: ["audit:read"] });
    expect(
      (
        await tenantRequest(
          "/api/v1/workspaces/" + sharedOrganizationId + "/audit",
          admin.authorization,
        )
      ).status,
    ).toBe(200);
    expect((await tenantRequest("/api/v1/installation", admin.authorization)).status).toBe(403);
    await pool.query("DELETE FROM org_members WHERE user_id=$1", [securityInternalUserId]);
    await createDedicatedAccount({
      authUserId: securityAuthUserId,
      email: securityEmail,
      internalId: securityInternalUserId,
    });
    expect((await tenantRequest(posts, authorization)).status).toBe(401);
  });

  it("serializes issuance at capacity and excludes expired credentials", async () => {
    const jwt = await web();
    const key = await create(jwt);
    await pool.query(
      `INSERT INTO member_api_keys (id, user_id, org_id, name, digest, permissions, created_at, expires_at)
      SELECT gen_random_uuid(), user_id, org_id, name, digest, permissions, created_at, expires_at FROM member_api_keys, generate_series(1,18) WHERE id=$1`,
      [key.id],
    );
    const responses = await Promise.all([issue(jwt), issue(jwt)]);
    expect(responses.map((r) => r.status).sort((a, b) => a - b)).toEqual([201, 409]);
    await pool.query("UPDATE member_api_keys SET expires_at=clock_timestamp() WHERE id=$1", [
      key.id,
    ]);
    expect((await tenantRequest("/api/v1/users/me", key.authorization)).status).toBe(401);
    expect((await issue(jwt)).status).toBe(201);
    const listed = await tenantRequest(path + "?limit=1&offset=20", jwt);
    expect(await listed.json()).toMatchObject({ has_more: false, items: [expect.anything()] });
  });

  it("survives sign-out but not security changes or suspension", async () => {
    for (const change of [
      'UPDATE "user" SET "twoFactorEnabled" = true WHERE id=$1',
      'UPDATE "user" SET "emailVerified" = false WHERE id=$1',
      `UPDATE "user" SET email = 'changed-security@medias.local' WHERE id=$1`,
      'UPDATE "account" SET password = NULL WHERE "userId"=$1',
      "UPDATE users SET suspended_at = now() WHERE auth_user_id=$1",
    ]) {
      const jwt = await web();
      const key = await create(jwt);
      await pool.query('DELETE FROM "session" WHERE "userId"=$1', [securityAuthUserId]);
      expect((await tenantRequest("/api/v1/users/me", key.authorization)).status).toBe(200);
      await pool.query(change, [securityAuthUserId]);
      await pool.query("UPDATE users SET suspended_at=NULL WHERE auth_user_id=$1", [
        securityAuthUserId,
      ]);
      await createDedicatedAccount({
        authUserId: securityAuthUserId,
        email: securityEmail,
        internalId: securityInternalUserId,
      });
      expect((await tenantRequest("/api/v1/users/me", key.authorization)).status).toBe(401);
    }
  });

  it("executes scoped brand-profile and post CRUD with idempotency, upload-session scope pass, and cross-key read-back", async () => {
    await pool.query("UPDATE org_members SET role = 'admin' WHERE user_id = $1", [
      securityInternalUserId,
    ]);
    const jwt = await web();
    const writer = await create(jwt, {
      permissions: ["brand-profile:manage", "brand-profile:read", "content:read", "content:write"],
    });
    const reader = await create(jwt, { permissions: ["content:read"] });
    let createdProfileId: string | undefined;

    try {
      expect(
        (await tenantRequest("/api/v1/users/me", reader.authorization, { method: "HEAD" })).status,
      ).toBe(200);
      expect(
        (
          await tenantRequest("/api/v1/users/me", reader.authorization, {
            headers: { "X-Workspace-ID": ` ${sharedOrganizationId.toUpperCase()} ` },
          })
        ).status,
      ).toBe(200);

      const profileKey = `api-key-bp-${crypto.randomUUID()}`;
      const profilePayload = JSON.stringify({
        color: "#1d4ed8",
        name: `API Key Brand ${crypto.randomUUID().slice(0, 8)}`,
      });
      const firstProfile = await tenantRequest("/api/v1/brand-profiles", writer.authorization, {
        body: profilePayload,
        headers: { "Idempotency-Key": profileKey },
        method: "POST",
      });
      expect(firstProfile.status).toBe(201);
      createdProfileId = stringField(recordOf(await firstProfile.json()), "id");

      const replayedProfile = await tenantRequest("/api/v1/brand-profiles", writer.authorization, {
        body: profilePayload,
        headers: { "Idempotency-Key": profileKey },
        method: "POST",
      });
      expect(replayedProfile.status).toBe(201);
      expect(stringField(recordOf(await replayedProfile.json()), "id")).toBe(createdProfileId);

      const postKey = `api-key-post-${crypto.randomUUID()}`;
      const createdPost = await tenantRequest("/api/v1/posts", writer.authorization, {
        body: JSON.stringify({
          brand_profile_id: createdProfileId,
          default_text: "Draft created with an API key",
        }),
        headers: { "Idempotency-Key": postKey },
        method: "POST",
      });
      expect(createdPost.status).toBe(201);
      const postId = stringField(recordOf(await createdPost.json()), "id");

      const updatedPost = await tenantRequest(`/api/v1/posts/${postId}`, writer.authorization, {
        body: JSON.stringify({
          brand_profile_id: createdProfileId,
          default_text: "Draft updated with an API key",
        }),
        headers: { "Idempotency-Key": `api-key-patch-${crypto.randomUUID()}` },
        method: "PATCH",
      });
      expect(updatedPost.status).toBe(200);

      const readPost = await tenantRequest(`/api/v1/posts/${postId}`, reader.authorization);
      expect(readPost.status).toBe(200);
      expect(stringField(recordOf(await readPost.json()), "default_text")).toBe(
        "Draft updated with an API key",
      );

      const listPosts = await tenantRequest("/api/v1/posts", reader.authorization);
      expect(listPosts.status).toBe(200);
      expect(await listPosts.text()).toContain(postId);

      const fakeSession = `/api/v1/asset-upload-sessions/${crypto.randomUUID()}`;
      expect((await tenantRequest(fakeSession, reader.authorization)).status).toBe(403);
      expect((await tenantRequest(fakeSession, writer.authorization)).status).toBe(404);

      const deletedDraft = await tenantRequest(`/api/v1/posts/${postId}`, writer.authorization, {
        body: JSON.stringify({ brand_profile_id: createdProfileId }),
        headers: { "Idempotency-Key": `api-key-del-${crypto.randomUUID()}` },
        method: "DELETE",
      });
      expect(deletedDraft.status).toBe(200);
      expect((await tenantRequest(`/api/v1/posts/${postId}`, reader.authorization)).status).toBe(
        404,
      );
    } finally {
      if (createdProfileId) {
        await pool.query("DELETE FROM brand_profiles WHERE id = $1", [createdProfileId]);
      }
    }
  });

  it("enforces content:delete-published before an admin API key can delete a published post", async () => {
    await pool.query("UPDATE org_members SET role = 'admin' WHERE user_id = $1", [
      securityInternalUserId,
    ]);
    const jwt = await web();
    const writeOnly = await create(jwt, { permissions: ["content:read", "content:write"] });
    const withPublishedDelete = await create(jwt, {
      permissions: ["content:read", "content:write", "content:delete-published"],
    });
    let postId: string | undefined;

    try {
      const created = await tenantRequest("/api/v1/posts", writeOnly.authorization, {
        body: JSON.stringify({
          brand_profile_id: seededProfileId,
          default_text: "Published post guarded by content:delete-published",
        }),
        headers: { "Idempotency-Key": `api-key-pub-${crypto.randomUUID()}` },
        method: "POST",
      });
      expect(created.status).toBe(201);
      postId = stringField(recordOf(await created.json()), "id");

      await pool.query(
        `INSERT INTO distributions (
           id, org_id, brand_profile_id, post_id, platform_account_id, platform, status,
           published_at, platform_post_id, attempt_count, last_attempt_at
         )
         VALUES ($1, $2, $3, $4, 'e0000000-0000-4000-8000-000000000001', 'youtube', 'published',
                 now(), 'api-key-pub-video', 1, now())`,
        [crypto.randomUUID(), sharedOrganizationId, seededProfileId, postId],
      );

      const denied = await tenantRequest(`/api/v1/posts/${postId}`, writeOnly.authorization, {
        body: JSON.stringify({ brand_profile_id: seededProfileId }),
        headers: { "Idempotency-Key": `api-key-pub-deny-${crypto.randomUUID()}` },
        method: "DELETE",
      });
      expect(denied.status).toBe(403);
      expect(await denied.text()).toContain("insufficient_api_key_scope");

      const allowed = await tenantRequest(
        `/api/v1/posts/${postId}`,
        withPublishedDelete.authorization,
        {
          body: JSON.stringify({ brand_profile_id: seededProfileId }),
          headers: { "Idempotency-Key": `api-key-pub-allow-${crypto.randomUUID()}` },
          method: "DELETE",
        },
      );
      expect(allowed.status).toBe(200);
      expect((await tenantRequest(`/api/v1/posts/${postId}`, writeOnly.authorization)).status).toBe(
        404,
      );
    } finally {
      if (postId) {
        await pool.query("DELETE FROM posts WHERE id = $1", [postId]);
      }
    }
  });

  it("enforces role-assignment scopes on invitations and member changes, plus workspace path isolation", async () => {
    await pool.query("UPDATE org_members SET role = 'admin' WHERE user_id = $1", [
      securityInternalUserId,
    ]);
    await pool.query("UPDATE users SET suspended_at = now() WHERE id = ANY($1::uuid[])", [
      [suspendedInternalUserId, twoFactorInternalUserId, unverifiedInternalUserId],
    ]);
    const jwt = await web();
    const viewerInviter = await create(jwt, {
      permissions: ["member:read", "member:invite", "member:assign-viewer"],
    });
    const viewerManager = await create(jwt, {
      permissions: ["member:read", "member:manage", "member:assign-viewer"],
    });
    const editorManager = await create(jwt, {
      permissions: ["member:read", "member:manage", "member:assign-editor"],
    });
    const auditReader = await create(jwt, { permissions: ["audit:read"] });
    const createdInvitationIds: string[] = [];

    const mailEnv: ApiRuntimeEnv = {
      ...env,
      MAIL: verifiedMailBinding,
      MAIL_FROM_ADDRESS: "no-reply@medias.test",
      MAIL_FROM_NAME: "Medias Test",
    };

    try {
      const base = `/api/v1/workspaces/${sharedOrganizationId}`;
      const viewerInvite = await tenantRequest(
        `${base}/invitations`,
        viewerInviter.authorization,
        {
          body: JSON.stringify({
            email: `api-key-viewer-${crypto.randomUUID().slice(0, 8)}@medias.local`,
            role: "viewer",
          }),
          headers: { "Idempotency-Key": `api-key-inv-v-${crypto.randomUUID()}` },
          method: "POST",
        },
        mailEnv,
      );
      expect(viewerInvite.status).toBe(201);
      const viewerInviteId = stringField(recordOf(await viewerInvite.json()), "id");
      createdInvitationIds.push(viewerInviteId);

      for (const disallowedRole of ["editor", "admin"] as const) {
        const deniedInvite = await tenantRequest(
          `${base}/invitations`,
          viewerInviter.authorization,
          {
            body: JSON.stringify({
              email: `api-key-${disallowedRole}-${crypto.randomUUID().slice(0, 8)}@medias.local`,
              role: disallowedRole,
            }),
            headers: { "Idempotency-Key": `api-key-inv-${disallowedRole}-${crypto.randomUUID()}` },
            method: "POST",
          },
          mailEnv,
        );
        expect(deniedInvite.status).toBe(403);
        expect(await deniedInvite.text()).toContain("insufficient_api_key_scope");
      }

      const editorInvite = await tenantRequest(
        `${base}/invitations`,
        jwt,
        {
          body: JSON.stringify({
            email: `api-key-editor-${crypto.randomUUID().slice(0, 8)}@medias.local`,
            role: "editor",
          }),
          headers: { "Idempotency-Key": `api-key-inv-e-${crypto.randomUUID()}` },
          method: "POST",
        },
        mailEnv,
      );
      expect(editorInvite.status).toBe(201);
      const editorInviteId = stringField(recordOf(await editorInvite.json()), "id");
      createdInvitationIds.push(editorInviteId);

      const deniedResend = await tenantRequest(
        `${base}/invitations/${editorInviteId}/resend`,
        viewerInviter.authorization,
        {
          headers: { "Idempotency-Key": `api-key-resend-${crypto.randomUUID()}` },
          method: "POST",
        },
        mailEnv,
      );
      expect(deniedResend.status).toBe(403);
      expect(await deniedResend.text()).toContain("insufficient_api_key_scope");

      const deniedRevoke = await tenantRequest(
        `${base}/invitations/${editorInviteId}`,
        viewerInviter.authorization,
        {
          headers: { "Idempotency-Key": `api-key-rev-e-${crypto.randomUUID()}` },
          method: "DELETE",
        },
      );
      expect(deniedRevoke.status).toBe(403);
      expect(await deniedRevoke.text()).toContain("insufficient_api_key_scope");

      const allowedRevoke = await tenantRequest(
        `${base}/invitations/${viewerInviteId}`,
        viewerInviter.authorization,
        {
          headers: { "Idempotency-Key": `api-key-rev-v-${crypto.randomUUID()}` },
          method: "DELETE",
        },
      );
      expect(allowedRevoke.status).toBe(204);

      const memberRoute = `${base}/members/${rateLimitInternalUserId}`;
      const demote = await tenantRequest(memberRoute, viewerManager.authorization, {
        body: JSON.stringify({ role: "viewer" }),
        headers: { "Idempotency-Key": `api-key-demote-${crypto.randomUUID()}` },
        method: "PATCH",
      });
      expect(demote.status).toBe(200);

      const deniedPromote = await tenantRequest(memberRoute, viewerManager.authorization, {
        body: JSON.stringify({ role: "editor" }),
        headers: { "Idempotency-Key": `api-key-promote-deny-${crypto.randomUUID()}` },
        method: "PATCH",
      });
      expect(deniedPromote.status).toBe(403);
      expect(await deniedPromote.text()).toContain("insufficient_api_key_scope");

      const allowedPromote = await tenantRequest(memberRoute, editorManager.authorization, {
        body: JSON.stringify({ role: "editor" }),
        headers: { "Idempotency-Key": `api-key-promote-ok-${crypto.randomUUID()}` },
        method: "PATCH",
      });
      expect(allowedPromote.status).toBe(200);

      expect(
        (
          await tenantRequest(
            `/api/v1/workspaces/${sharedOrganizationId.toUpperCase()}/audit`,
            auditReader.authorization,
          )
        ).status,
      ).toBe(200);
      const wrongWorkspace = await tenantRequest(
        `/api/v1/workspaces/${crypto.randomUUID()}/audit`,
        auditReader.authorization,
      );
      expect(wrongWorkspace.status).toBe(403);
      expect(await wrongWorkspace.text()).toContain("insufficient_api_key_scope");
    } finally {
      await pool.query("UPDATE org_members SET role = 'editor' WHERE user_id = $1", [
        rateLimitInternalUserId,
      ]);
      if (createdInvitationIds.length > 0) {
        await pool.query("DELETE FROM workspace_invitations WHERE id = ANY($1::uuid[])", [
          createdInvitationIds,
        ]);
      }
    }
  });

  it("validates inputs, rate-limits password reauth, blocks impersonation, bans, unverified email, and reports key states", async () => {
    const jwt = await web();

    for (const badName of ["   ", "bad\nname", "a".repeat(101)]) {
      expect((await issue(jwt, { name: badName })).status, badName).toBe(422);
    }
    expect((await tenantRequest(`${path}/not-a-uuid`, jwt, { method: "DELETE" })).status).toBe(404);

    const active = await create(jwt, { permissions: ["content:read", "content:write"] });
    const expiring = await create(jwt, { permissions: ["content:read"] });
    const revoking = await create(jwt, { permissions: ["content:read"] });

    for (const malformed of [
      "Bearer mlt_key_not-a-uuid." + "a".repeat(64),
      `Bearer mlt_key_${active.id}.short`,
      `Bearer mlt_key_${active.id.toUpperCase()}.${"a".repeat(64)}`,
    ]) {
      expect((await tenantRequest("/api/v1/users/me", malformed)).status, malformed).toBe(401);
    }
    expect((await signOutWithBearer(active.secret)).status).toBe(401);

    await pool.query("UPDATE org_members SET role = 'viewer' WHERE user_id = $1", [
      securityInternalUserId,
    ]);
    await pool.query("UPDATE member_api_keys SET expires_at = clock_timestamp() WHERE id = $1", [
      expiring.id,
    ]);
    expect((await tenantRequest(`${path}/${revoking.id}`, jwt, { method: "DELETE" })).status).toBe(
      204,
    );

    const listed = recordOf(await (await tenantRequest(path, jwt)).json());
    const items = listed.items as Array<{
      effective_permissions: string[];
      id: string;
      permissions: string[];
      state: string;
    }>;
    expect(listed.grantable_permissions).not.toContain("content:write");
    expect(items.find((entry) => entry.id === active.id)).toMatchObject({
      effective_permissions: ["content:read"],
      permissions: ["content:read", "content:write"],
      state: "active",
    });
    expect(items.find((entry) => entry.id === expiring.id)).toMatchObject({
      effective_permissions: [],
      state: "expired",
    });
    expect(items.find((entry) => entry.id === revoking.id)).toMatchObject({
      effective_permissions: [],
      state: "revoked",
    });

    await pool.query("UPDATE org_members SET role = 'editor' WHERE user_id = $1", [
      securityInternalUserId,
    ]);
    await pool.query(`UPDATE "user" SET banned = TRUE WHERE id = $1`, [securityAuthUserId]);
    expect((await tenantRequest("/api/v1/users/me", active.authorization)).status).toBe(401);
    await pool.query(`UPDATE "user" SET banned = FALSE WHERE id = $1`, [securityAuthUserId]);
    expect((await tenantRequest("/api/v1/users/me", active.authorization)).status).toBe(200);

    await pool.query(`UPDATE "session" SET "impersonatedBy" = 'operator-1' WHERE "userId" = $1`, [
      securityAuthUserId,
    ]);
    expect((await tenantRequest(path, jwt)).status).toBe(403);
    expect((await issue(jwt)).status).toBe(403);
    expect((await tenantRequest(`${path}/${active.id}`, jwt, { method: "DELETE" })).status).toBe(
      403,
    );
    await pool.query(`UPDATE "session" SET "impersonatedBy" = NULL WHERE "userId" = $1`, [
      securityAuthUserId,
    ]);

    expect((await issue(jwt, { current_password: "wrong" })).status).toBe(403);
    await pool.query(
      `INSERT INTO auth_rate_limits (action, subject, window_start, attempt_count, expires_at)
       SELECT 'api-key-issue', $1,
              date_bin(make_interval(secs => 600), now(), 'epoch') + offset_interval,
              30,
              now() + interval '10 minutes' + offset_interval
       FROM unnest(ARRAY[interval '0 seconds', interval '10 minutes']) AS offset_interval
       ON CONFLICT (action, subject, window_start) DO UPDATE
         SET attempt_count = 30,
             expires_at = GREATEST(auth_rate_limits.expires_at, EXCLUDED.expires_at),
             updated_at = now()`,
      [securityInternalUserId],
    );
    const limited = await issue(jwt);
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBeTruthy();

    await pool.query(`UPDATE "user" SET "emailVerified" = FALSE WHERE id = $1`, [
      unverifiedAuthUserId,
    ]);
    const unverifiedJwt = await web(unverifiedEmail);
    const unverifiedKey = await create(unverifiedJwt);
    const verificationResponse = await verificationApp.request(
      `${verificationOrigin}/api/v1/users/me`,
      {
        headers: {
          Authorization: unverifiedKey.authorization,
          "CF-Connecting-IP": randomIp(),
          Origin: verificationAppOrigin,
        },
      },
      verificationEnv,
    );
    expect(verificationResponse.status).toBe(403);
    expect(await verificationResponse.text()).toContain("email_verification_required");
  });
});

describe("device code issuance contract", () => {
  it("issues an unpredictable code bound to medias-cli with absolute same-origin verification links", async () => {
    const { body, response } = await issueDeviceCode({ host: "http://api.internal.test" });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");

    const deviceCode = stringField(body, "device_code");
    const userCode = stringField(body, "user_code");
    expect(deviceCode.length).toBeGreaterThanOrEqual(32);
    expect(userCode).toHaveLength(6);
    expect(deviceCode).not.toBe(userCode);
    expect(numberField(body, "expires_in")).toBe(600);
    expect(numberField(body, "interval")).toBe(5);
    expect(stringField(body, "verification_uri")).toBe(`${authOrigin}/device`);

    const complete = new URL(stringField(body, "verification_uri_complete"));
    expect(complete.origin).toBe(authOrigin);
    expect(complete.pathname).toBe("/device");
    expect(complete.searchParams.get("user_code")).toBe(userCode);
    expect(complete.toString()).not.toContain(deviceCode);
  });

  it("rejects unsupported clients, pre-bound users, non-JSON bodies, and untrusted origins", async () => {
    const wrongClient = await issueDeviceCode({ clientId: "some-other-cli" });
    expect(wrongClient.response.status).toBe(400);
    expect(await deviceError(wrongClient.response)).toMatchObject({ error: "invalid_client" });
    const paddedClient = await issueDeviceCode({ clientId: " medias-cli " });
    expect(paddedClient.response.status).toBe(400);
    expect(await deviceError(paddedClient.response)).toMatchObject({ error: "invalid_client" });

    const prebound = await issueDeviceCode({
      body: { user_id: gammaAuthUserId },
    });
    expect(prebound.response.status).toBe(400);
    expect(await deviceError(prebound.response)).toMatchObject({ error: "invalid_request" });

    const form = await authRequest("/api/auth/device/code", {
      body: "client_id=medias-cli",
      headers: {
        "CF-Connecting-IP": randomIp(),
        "Content-Type": "application/x-www-form-urlencoded",
      },
      method: "POST",
    });
    expect(form.status).toBe(400);
    expect(await deviceError(form)).toMatchObject({ error: "invalid_request" });

    const untrusted = await issueDeviceCode({ origin: "http://evil.test" });
    expect(untrusted.response.status).toBe(403);
  });
});

describe("browser verification and consent ownership", () => {
  it("claims, approves, and redeems exactly once while binding approval to the verifying session", async () => {
    const first = await signIn(gammaEmail);
    const second = await signIn(gammaEmail);
    expect(first.userId).toBe(second.userId);
    expect(first.cookie).not.toBe(second.cookie);

    const { body } = await issueDeviceCode();
    const userCode = stringField(body, "user_code");
    const deviceCode = stringField(body, "device_code");

    const verified = await verifyDeviceCode(first.cookie, userCode);
    expect(verified.status).toBe(200);
    const review = recordOf(await verified.json());
    expect(review).toMatchObject({
      client_id: "medias-cli",
      status: "pending",
      user_code: userCode,
    });

    const sameMemberOtherSession = await decideDeviceCode(second.cookie, "approve", userCode);
    expect(sameMemberOtherSession.status).toBe(403);
    expect(await deviceError(sameMemberOtherSession)).toMatchObject({ error: "access_denied" });

    const approved = await decideDeviceCode(first.cookie, "approve", userCode);
    expect(approved.status).toBe(200);
    expect(await approved.json()).toEqual({ success: true });

    const redeemed = await redeemDeviceCode(deviceCode);
    expect(redeemed.status).toBe(200);
    expect(redeemed.headers.get("cache-control")).toContain("no-store");
    const token = recordOf(await redeemed.json());
    expect(token.token_type).toBe("Bearer");
    expect(token.scope).toBe("");
    expect(numberField(token, "expires_in")).toBeGreaterThan(0);
    expect(typeof token.access_token).toBe("string");

    await advanceTokenPollingWindow();
    const replay = await redeemDeviceCode(deviceCode);
    expect(replay.status).toBe(400);
    expect(await deviceError(replay)).toMatchObject({ error: "invalid_grant" });
  });

  it("refuses approval from a different member and never claims their verification view", async () => {
    const gamma = await signIn(gammaEmail);
    const delta = await signIn(deltaEmail);
    const { body } = await issueDeviceCode();
    const userCode = stringField(body, "user_code");

    const gammaView = await verifyDeviceCode(gamma.cookie, userCode);
    expect(gammaView.status).toBe(200);

    const deltaView = await verifyDeviceCode(delta.cookie, userCode);
    expect(deltaView.status).toBe(200);
    const unclaimedView = recordOf(await deltaView.json());
    expect(unclaimedView.status).toBe("pending");
    expect(unclaimedView.client_id).toBeUndefined();

    const deltaDecision = await decideDeviceCode(delta.cookie, "approve", userCode);
    expect(deltaDecision.status).toBe(403);
    expect(await deviceError(deltaDecision)).toMatchObject({ error: "access_denied" });

    expect((await decideDeviceCode(gamma.cookie, "approve", userCode)).status).toBe(200);
  });

  it("denies a pending request after its claiming browser session ends instead of re-claiming it", async () => {
    const claiming = await signIn(gammaEmail);
    const { body } = await issueDeviceCode();
    const userCode = stringField(body, "user_code");
    const deviceCode = stringField(body, "device_code");
    expect((await verifyDeviceCode(claiming.cookie, userCode)).status).toBe(200);

    const signedOut = await authPostJson("/api/auth/sign-out", {}, { cookie: claiming.cookie });
    expect(signedOut.status).toBe(200);

    const replacement = await signIn(gammaEmail);
    const verification = await verifyDeviceCode(replacement.cookie, userCode);
    expect(verification.status).toBe(200);
    expect(recordOf(await verification.json()).status).toBe("denied");

    const approval = await decideDeviceCode(replacement.cookie, "approve", userCode);
    expect(approval.status).toBe(400);
    expect(await deviceError(approval)).toMatchObject({ error: "invalid_request" });

    const redemption = await redeemDeviceCode(deviceCode);
    expect(redemption.status).toBe(400);
    expect(await deviceError(redemption)).toMatchObject({ error: "access_denied" });
  });

  it("requires an authenticated browser session for approval, denial, and claims", async () => {
    const { body } = await issueDeviceCode();
    const userCode = stringField(body, "user_code");

    const anonymousView = await verifyDeviceCode(undefined, userCode);
    expect(anonymousView.status).toBe(200);
    const anonymousReview = recordOf(await anonymousView.json());
    expect(anonymousReview.status).toBe("pending");
    expect(anonymousReview.client_id).toBeUndefined();

    for (const decision of ["approve", "deny"] as const) {
      const response = await decideDeviceCode(undefined, decision, userCode);
      expect(response.status).toBe(401);
      expect(await deviceError(response)).toMatchObject({ error: "unauthorized" });
    }

    const { body: pending } = await issueDeviceCode();
    const pendingToken = await redeemDeviceCode(stringField(pending, "device_code"));
    expect(pendingToken.status).toBe(400);
    expect(await deviceError(pendingToken)).toMatchObject({ error: "authorization_pending" });
  });

  it("denies access, reports access_denied once, and rejects malformed or unknown codes", async () => {
    const { cookie } = await signIn(gammaEmail);
    const { body } = await issueDeviceCode();
    const userCode = stringField(body, "user_code");
    const deviceCode = stringField(body, "device_code");

    expect((await verifyDeviceCode(cookie, userCode)).status).toBe(200);
    expect((await decideDeviceCode(cookie, "deny", userCode)).status).toBe(200);

    const denied = await redeemDeviceCode(deviceCode);
    expect(denied.status).toBe(400);
    expect(await deviceError(denied)).toMatchObject({ error: "access_denied" });

    await advanceTokenPollingWindow();
    const replay = await redeemDeviceCode(deviceCode);
    expect(replay.status).toBe(400);
    expect(await deviceError(replay)).toMatchObject({ error: "invalid_grant" });

    const malformedView = await verifyDeviceCode(cookie, "NOT-A-CODE");
    expect(malformedView.status).toBe(400);
    expect(await deviceError(malformedView)).toMatchObject({ error: "invalid_request" });

    const unknown = await redeemDeviceCode(`unknown-${crypto.randomUUID()}`);
    expect(unknown.status).toBe(400);
    expect(await deviceError(unknown)).toMatchObject({ error: "invalid_grant" });
  });

  it("expires pending authorization without minting a session", async () => {
    const { cookie } = await signIn(gammaEmail);
    const expiredViewCode = await issueDeviceCode();
    const expiredTokenCode = await issueDeviceCode();
    const pool = systemPoolFor(databaseOf(env));
    await pool.query(
      `UPDATE "deviceCode" SET "expiresAt" = now() - interval '1 second'
       WHERE "deviceCode" = ANY($1::text[])`,
      [
        [
          stringField(expiredViewCode.body, "device_code"),
          stringField(expiredTokenCode.body, "device_code"),
        ],
      ],
    );

    const expiredView = await verifyDeviceCode(
      cookie,
      stringField(expiredViewCode.body, "user_code"),
    );
    expect(expiredView.status).toBe(400);
    expect(await deviceError(expiredView)).toMatchObject({ error: "expired_token" });

    const expiredToken = await redeemDeviceCode(stringField(expiredTokenCode.body, "device_code"));
    expect(expiredToken.status).toBe(400);
    expect(await deviceError(expiredToken)).toMatchObject({ error: "expired_token" });
  });

  it("reports slow_down for polling faster than the advertised interval", async () => {
    const { body } = await issueDeviceCode();
    const deviceCode = stringField(body, "device_code");
    const ip = randomIp();

    const first = await redeemDeviceCode(deviceCode, { ip });
    expect(first.status).toBe(400);
    expect(await deviceError(first)).toMatchObject({ error: "authorization_pending" });

    await advanceTokenPollingWindow();
    const tooFast = await redeemDeviceCode(deviceCode, { ip });
    expect(tooFast.status).toBe(400);
    expect(await deviceError(tooFast)).toMatchObject({ error: "slow_down" });
  });

  it("rejects a token request bound to a different client", async () => {
    const { body } = await issueDeviceCode();
    const response = await redeemDeviceCode(stringField(body, "device_code"), {
      clientId: "another-client",
    });
    expect(response.status).toBe(400);
    expect(await deviceError(response)).toMatchObject({ error: "invalid_client" });
  });

  it("allows only one of two concurrent redemptions", async () => {
    const { cookie } = await signIn(gammaEmail);
    const { body } = await issueDeviceCode();
    const userCode = stringField(body, "user_code");
    const deviceCode = stringField(body, "device_code");
    expect((await verifyDeviceCode(cookie, userCode)).status).toBe(200);
    expect((await decideDeviceCode(cookie, "approve", userCode)).status).toBe(200);

    const sessionsBefore = await systemPoolFor(databaseOf(env)).query<{ count: string }>(
      `SELECT count(*)::text AS count FROM "session" WHERE "userId" = $1`,
      [gammaAuthUserId],
    );

    const responses = await Promise.all([
      redeemDeviceCode(deviceCode),
      redeemDeviceCode(deviceCode),
    ]);
    expect(responses.filter((response) => response.status === 200)).toHaveLength(1);
    const rejection = responses.find((response) => response.status !== 200)!;
    expect(rejection.status).toBe(400);
    const rejectionError = await deviceError(rejection);
    expect(["invalid_grant", "slow_down"]).toContain(rejectionError.error);

    const sessionsAfter = await systemPoolFor(databaseOf(env)).query<{ count: string }>(
      `SELECT count(*)::text AS count FROM "session" WHERE "userId" = $1`,
      [gammaAuthUserId],
    );
    expect(Number(sessionsAfter.rows[0]?.count)).toBe(Number(sessionsBefore.rows[0]?.count) + 1);
  });

  it("mints a session only once a poll that observed the grant pending is followed by approval", async () => {
    const browser = await signIn(gammaEmail);
    const { body } = await issueDeviceCode();
    const userCode = stringField(body, "user_code");
    const deviceCode = stringField(body, "device_code");
    expect((await verifyDeviceCode(browser.cookie, userCode)).status).toBe(200);

    const sessionsBefore = await systemPoolFor(databaseOf(env)).query<{ count: string }>(
      `SELECT count(*)::text AS count FROM "session" WHERE "userId" = $1`,
      [gammaAuthUserId],
    );
    const pendingPoll = await redeemDeviceCode(deviceCode);
    expect(pendingPoll.status).toBe(400);
    expect(await deviceError(pendingPoll)).toMatchObject({ error: "authorization_pending" });
    const afterPending = await systemPoolFor(databaseOf(env)).query<{ count: string }>(
      `SELECT count(*)::text AS count FROM "session" WHERE "userId" = $1`,
      [gammaAuthUserId],
    );
    expect(afterPending.rows[0]?.count).toBe(sessionsBefore.rows[0]?.count);

    expect((await decideDeviceCode(browser.cookie, "approve", userCode)).status).toBe(200);
    await advanceTokenPollingWindow();
    await systemPoolFor(databaseOf(env)).query(
      `UPDATE "deviceCode" SET "lastPolledAt" = NULL WHERE "deviceCode" = $1`,
      [deviceCode],
    );
    const response = await redeemDeviceCode(deviceCode);
    expect(response.status, "device token exchange").toBe(200);
    const accessToken = stringField(recordOf(await response.json()), "access_token");
    const session = await getSessionWithBearer(accessToken);
    expect(session.status).toBe(200);
    expect(stringField(recordOf(recordOf(await session.json()).user), "email")).toBe(gammaEmail);
    const afterApproval = await systemPoolFor(databaseOf(env)).query<{ count: string }>(
      `SELECT count(*)::text AS count FROM "session" WHERE "userId" = $1`,
      [gammaAuthUserId],
    );
    expect(Number(afterApproval.rows[0]?.count)).toBe(Number(sessionsBefore.rows[0]?.count) + 1);
  });
});

describe("native session transport and revocation", () => {
  it("logs stored credential provenance despite spoofed hints and clears attribution after revocation", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const signedIn = await authPostJson("/api/auth/sign-in/email", {
      email: gammaEmail,
      password: seedPassword,
      clientChannel: "cli",
    });
    expect(signedIn.status).toBe(200);
    const cookie = sessionCookiePair(signedIn);
    const browserSession = await getSessionWithCookie(cookie);
    const browserJwt = browserSession.headers.get("set-auth-jwt");
    const browserId = stringField(recordOf(recordOf(await browserSession.json()).session), "id");
    expect(browserJwt).toBeTruthy();

    const { body } = await issueDeviceCode();
    const userCode = stringField(body, "user_code");
    const deviceCode = stringField(body, "device_code");
    expect((await verifyDeviceCode(cookie, userCode)).status).toBe(200);
    expect((await decideDeviceCode(cookie, "approve", userCode)).status).toBe(200);
    const redeemed = await authPostJson("/api/auth/device/token", {
      client_id: "medias-cli",
      device_code: deviceCode,
      grant_type: "urn:ietf:params:oauth:grant-type:device_code",
      clientChannel: "web",
    });
    expect(redeemed.status).toBe(200);
    const accessToken = stringField(recordOf(await redeemed.json()), "access_token");
    const cliSession = await getSessionWithBearer(accessToken);
    const cliJwt = cliSession.headers.get("set-auth-jwt");
    const cliId = stringField(recordOf(recordOf(await cliSession.json()).session), "id");
    expect(cliJwt).toBeTruthy();
    expect(cliId).not.toBe(browserId);

    for (const [channel, jwt, sessionId] of [
      ["web", browserJwt, browserId],
      ["cli", cliJwt, cliId],
    ] as const) {
      const requestId = `provenance-${channel}-${crypto.randomUUID()}`;
      const response = await tenantRequest("/api/v1/users/me", `Bearer ${jwt}`, {
        headers: {
          "X-Request-ID": requestId,
          "X-Client-Channel": channel === "web" ? "cli" : "web",
          "User-Agent": channel === "web" ? "medias-cli/spoof" : "Mozilla/5.0",
        },
      });
      expect(response.status).toBe(200);
      const profile = recordOf(await response.json());
      expect(logRecords(info)).toContainEqual(
        expect.objectContaining({
          request_id: requestId,
          context: expect.objectContaining({
            event: "http_request",
            client_channel: channel,
            auth_method: "session_jwt",
            actor_id: stringField(profile, "id"),
            credential_id: sessionId,
          }),
        }),
      );
    }

    await systemPoolFor(databaseOf(env)).query(
      `UPDATE "session" SET "expiresAt" = now() + interval '1 hour' WHERE id = $1`,
      [cliId],
    );
    const renewed = await getSessionWithBearer(accessToken);
    const renewedJwt = renewed.headers.get("set-auth-jwt");
    expect(renewedJwt).toBeTruthy();
    expect((await identityFor(env, await (await jwtVerifier())(renewedJwt!))).clientChannel).toBe(
      "cli",
    );
    await systemPoolFor(databaseOf(env)).query(
      `UPDATE "session" SET "clientChannel" = 'unknown' WHERE id = $1`,
      [cliId],
    );
    const unknownRequestId = `provenance-unknown-${crypto.randomUUID()}`;
    expect(
      (
        await tenantRequest("/api/v1/users/me", `Bearer ${cliJwt}`, {
          headers: { "X-Request-ID": unknownRequestId, "X-Client-Channel": "api" },
        })
      ).status,
    ).toBe(200);
    expect(logRecords(info)).toContainEqual(
      expect.objectContaining({
        request_id: unknownRequestId,
        context: expect.objectContaining({
          client_channel: "unknown",
          auth_method: "session_jwt",
          credential_id: cliId,
        }),
      }),
    );

    expect((await signOutWithBearer(accessToken)).status).toBe(200);
    const revokedRequestId = `provenance-revoked-${crypto.randomUUID()}`;
    expect(
      (
        await tenantRequest("/api/v1/users/me", `Bearer ${cliJwt}`, {
          headers: { "X-Request-ID": revokedRequestId, "X-Client-Channel": "cli" },
        })
      ).status,
    ).toBe(401);
    const revokedLog = logRecords(info).find((record) => record.request_id === revokedRequestId);
    const revokedContext = recordOf(revokedLog?.context);
    expect(revokedContext).toMatchObject({
      client_channel: "unknown",
      auth_method: "unknown",
      outcome: 401,
    });
    expect(revokedContext).not.toHaveProperty("actor_id");
    expect(revokedContext).not.toHaveProperty("credential_id");
    const serializedLogs = JSON.stringify(logRecords(info));
    for (const secret of [accessToken, browserJwt!, cliJwt!, deviceCode, cookie]) {
      expect(serializedLogs).not.toContain(secret);
    }
  });

  it("retains CLI provenance when a password change replaces and revokes the original credential", async () => {
    const browser = await signIn(securityEmail);
    const { body } = await issueDeviceCode();
    const userCode = stringField(body, "user_code");
    expect((await verifyDeviceCode(browser.cookie, userCode)).status).toBe(200);
    expect((await decideDeviceCode(browser.cookie, "approve", userCode)).status).toBe(200);
    const redeemed = await redeemDeviceCode(stringField(body, "device_code"));
    const original = stringField(recordOf(await redeemed.json()), "access_token");
    const originalSession = await getSessionWithBearer(original);
    const originalJwt = originalSession.headers.get("set-auth-jwt");
    expect(originalJwt).toBeTruthy();

    const changed = await authRequest("/api/auth/change-password", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${original}`,
        "Content-Type": "application/json",
        "CF-Connecting-IP": randomIp(),
        Origin: appOrigin,
      },
      body: JSON.stringify({
        currentPassword: dedicatedPassword,
        newPassword: crypto.randomUUID(),
        revokeOtherSessions: true,
      }),
    });
    expect(changed.status).toBe(200);
    const replacement = stringField(recordOf(await changed.json()), "token");
    const session = await getSessionWithBearer(replacement);
    const jwt = session.headers.get("set-auth-jwt");
    expect(jwt).toBeTruthy();
    const identity = await identityFor(env, await (await jwtVerifier())(jwt!));
    expect(identity.clientChannel).toBe("cli");
    expect((await tenantRequest("/api/v1/users/me", `Bearer ${jwt}`)).status).toBe(200);
    expect((await tenantRequest("/api/v1/users/me", `Bearer ${originalJwt}`)).status).toBe(401);
  });

  it("mints CLI JWTs, renews the session, and keeps the browser session after CLI sign-out", async () => {
    const browser = await signIn(gammaEmail);
    const { body } = await issueDeviceCode();
    const userCode = stringField(body, "user_code");
    expect((await verifyDeviceCode(browser.cookie, userCode)).status).toBe(200);
    expect((await decideDeviceCode(browser.cookie, "approve", userCode)).status).toBe(200);

    const redeemed = await redeemDeviceCode(stringField(body, "device_code"));
    expect(redeemed.status).toBe(200);
    const accessToken = stringField(recordOf(await redeemed.json()), "access_token");

    const sessionResponse = await getSessionWithBearer(accessToken);
    expect(sessionResponse.status).toBe(200);
    expect(sessionResponse.headers.get("cache-control")).toContain("no-store");
    const session = recordOf(await sessionResponse.json());
    const sessionUser = recordOf(session.session);
    expect(stringField(recordOf(session.user), "id")).toBe(browser.userId);
    expect(stringField(recordOf(session.user), "email")).toBe(gammaEmail);

    const jwt = sessionResponse.headers.get("set-auth-jwt");
    expect(jwt).toBeTruthy();
    const payload = recordOf(JSON.parse(Buffer.from(jwt!.split(".")[1]!, "base64url").toString()));
    expect(payload.sub).toBe(browser.userId);
    expect(payload.email).toBe(gammaEmail);
    expect(typeof jwtClaims(payload).sessionId).toBe("string");

    const sessionId = stringField(sessionUser, "id");
    await systemPoolFor(databaseOf(env)).query(
      `UPDATE "session" SET "expiresAt" = now() + interval '1 hour' WHERE id = $1`,
      [sessionId],
    );
    const renewed = await getSessionWithBearer(accessToken);
    expect(renewed.status).toBe(200);
    const renewedUser = recordOf(recordOf(await renewed.json()).user);
    expect(stringField(renewedUser, "id")).toBe(browser.userId);
    const replacement = renewed.headers.get("set-auth-token");
    expect(replacement).toBeTruthy();
    expect(renewed.headers.get("set-auth-jwt")).toBeTruthy();
    const replacementSession = await getSessionWithBearer(replacement!);
    expect(replacementSession.status).toBe(200);

    const authorized = await tenantRequest("/api/v1/posts", `Bearer ${jwt}`);
    expect(authorized.status).toBe(200);
    const rawCredential = await tenantRequest("/api/v1/posts", `Bearer ${accessToken}`);
    expect(rawCredential.status).toBe(401);
    const cookieCredential = await app.request(
      "/api/v1/posts",
      { headers: { Cookie: browser.cookie, "CF-Connecting-IP": randomIp(), Origin: appOrigin } },
      env,
    );
    expect(cookieCredential.status).toBe(401);

    const signOut = await signOutWithBearer(accessToken);
    expect(signOut.status).toBe(200);

    const revokedSession = await getSessionWithBearer(accessToken);
    expect(revokedSession.status).toBe(200);
    expect(await revokedSession.json()).toBeNull();
    expect(await (await getSessionWithBearer(replacement!)).json()).toBeNull();

    const revoked = await tenantRequest("/api/v1/posts", `Bearer ${jwt}`);
    expect(revoked.status).toBe(401);

    const browserStillLive = await getSessionWithCookie(browser.cookie);
    expect(browserStillLive.status).toBe(200);
    expect(stringField(recordOf(recordOf(await browserStillLive.json()).user), "email")).toBe(
      gammaEmail,
    );
  });

  it("keeps a redeemed CLI session after the approving browser signs out", async () => {
    const browser = await signIn(gammaEmail);
    const { body } = await issueDeviceCode();
    const userCode = stringField(body, "user_code");
    const deviceCode = stringField(body, "device_code");
    expect((await verifyDeviceCode(browser.cookie, userCode)).status).toBe(200);
    expect((await decideDeviceCode(browser.cookie, "approve", userCode)).status).toBe(200);

    const redeemed = await redeemDeviceCode(deviceCode);
    expect(redeemed.status).toBe(200);
    const accessToken = stringField(recordOf(await redeemed.json()), "access_token");
    const sessionResponse = await getSessionWithBearer(accessToken);
    expect(sessionResponse.status).toBe(200);
    const jwt = sessionResponse.headers.get("set-auth-jwt");
    expect(jwt).toBeTruthy();

    const browserSignOut = await authPostJson("/api/auth/sign-out", {}, { cookie: browser.cookie });
    expect(browserSignOut.status).toBe(200);
    expect(await (await getSessionWithCookie(browser.cookie)).json()).toBeNull();

    const cliSession = await getSessionWithBearer(accessToken);
    expect(cliSession.status).toBe(200);
    expect(stringField(recordOf(recordOf(await cliSession.json()).user), "email")).toBe(gammaEmail);
    expect((await tenantRequest("/api/v1/posts", `Bearer ${jwt}`)).status).toBe(200);
  });

  it("reports an expired CLI session as unusable", async () => {
    const browser = await signIn(securityEmail);
    const { body } = await issueDeviceCode();
    const userCode = stringField(body, "user_code");
    expect((await verifyDeviceCode(browser.cookie, userCode)).status).toBe(200);
    expect((await decideDeviceCode(browser.cookie, "approve", userCode)).status).toBe(200);
    const redeemed = await redeemDeviceCode(stringField(body, "device_code"));
    expect(redeemed.status).toBe(200);
    const accessToken = stringField(recordOf(await redeemed.json()), "access_token");
    const sessionResponse = await getSessionWithBearer(accessToken);
    expect(sessionResponse.status).toBe(200);
    const jwt = sessionResponse.headers.get("set-auth-jwt");
    expect(jwt).toBeTruthy();
    const sessionId = stringField(recordOf(recordOf(await sessionResponse.json()).session), "id");

    await systemPoolFor(databaseOf(env)).query(
      `UPDATE "session" SET "expiresAt" = now() - interval '1 second' WHERE id = $1`,
      [sessionId],
    );
    const expiredSession = await getSessionWithBearer(accessToken);
    expect(expiredSession.status).toBe(200);
    expect(await expiredSession.json()).toBeNull();
    expect((await tenantRequest("/api/v1/posts", `Bearer ${jwt}`)).status).toBe(401);
    const browserStillLive = await getSessionWithCookie(browser.cookie);
    expect(browserStillLive.status).toBe(200);
    expect(stringField(recordOf(recordOf(await browserStillLive.json()).user), "email")).toBe(
      securityEmail,
    );
  });

  it("keeps Viewer read-only and Editor write access for CLI sessions", async () => {
    const delta = await signIn(deltaEmail);
    const viewerCode = await issueDeviceCode({ body: { scope: "admin write" } });
    expect(
      (await verifyDeviceCode(delta.cookie, stringField(viewerCode.body, "user_code"))).status,
    ).toBe(200);
    expect(
      (await decideDeviceCode(delta.cookie, "approve", stringField(viewerCode.body, "user_code")))
        .status,
    ).toBe(200);
    const viewerTokenResponse = await redeemDeviceCode(stringField(viewerCode.body, "device_code"));
    expect(viewerTokenResponse.status).toBe(200);
    const viewerToken = stringField(recordOf(await viewerTokenResponse.json()), "access_token");
    const viewerSession = await getSessionWithBearer(viewerToken);
    const viewerJwt = viewerSession.headers.get("set-auth-jwt");
    expect(viewerJwt).toBeTruthy();

    expect((await tenantRequest("/api/v1/posts", `Bearer ${viewerJwt}`)).status).toBe(200);
    const viewerMutation = await tenantRequest("/api/v1/posts", `Bearer ${viewerJwt}`, {
      body: JSON.stringify({ brand_profile_id: seededProfileId, title: "Viewer draft" }),
      headers: { "Idempotency-Key": `device-viewer-${crypto.randomUUID()}` },
      method: "POST",
    });
    expect(viewerMutation.status).toBe(403);

    const gamma = await signIn(gammaEmail);
    const editorCode = await issueDeviceCode();
    expect(
      (await verifyDeviceCode(gamma.cookie, stringField(editorCode.body, "user_code"))).status,
    ).toBe(200);
    expect(
      (await decideDeviceCode(gamma.cookie, "approve", stringField(editorCode.body, "user_code")))
        .status,
    ).toBe(200);
    const editorTokenResponse = await redeemDeviceCode(stringField(editorCode.body, "device_code"));
    expect(editorTokenResponse.status).toBe(200);
    const editorToken = stringField(recordOf(await editorTokenResponse.json()), "access_token");
    const editorJwt = (await getSessionWithBearer(editorToken)).headers.get("set-auth-jwt");
    expect(editorJwt).toBeTruthy();

    const created = await tenantRequest("/api/v1/posts", `Bearer ${editorJwt}`, {
      body: JSON.stringify({
        brand_profile_id: seededProfileId,
        default_text: "CLI editor draft",
        title: `Device editor ${crypto.randomUUID().slice(0, 8)}`,
      }),
      headers: { "Idempotency-Key": `device-editor-${crypto.randomUUID()}` },
      method: "POST",
    });
    expect(created.status).toBe(201);
    const postId = stringField(recordOf(await created.json()), "id");
    const deleted = await tenantRequest(`/api/v1/posts/${postId}`, `Bearer ${editorJwt}`, {
      body: JSON.stringify({ brand_profile_id: seededProfileId }),
      headers: { "Idempotency-Key": `device-editor-delete-${postId}` },
      method: "DELETE",
    });
    expect(deleted.status).toBe(200);
  });

  it("does not issue a CLI session after the approving member is suspended", async () => {
    const suspended = await signIn(suspendedEmail);
    const activeCode = await issueDeviceCode();
    expect(
      (await verifyDeviceCode(suspended.cookie, stringField(activeCode.body, "user_code"))).status,
    ).toBe(200);
    expect(
      (
        await decideDeviceCode(
          suspended.cookie,
          "approve",
          stringField(activeCode.body, "user_code"),
        )
      ).status,
    ).toBe(200);
    const activeRedemption = await redeemDeviceCode(stringField(activeCode.body, "device_code"));
    expect(activeRedemption.status).toBe(200);
    const activeToken = stringField(recordOf(await activeRedemption.json()), "access_token");
    expect((await getSessionWithBearer(activeToken)).status).toBe(200);

    const { body } = await issueDeviceCode();
    const userCode = stringField(body, "user_code");
    expect((await verifyDeviceCode(suspended.cookie, userCode)).status).toBe(200);
    expect((await decideDeviceCode(suspended.cookie, "approve", userCode)).status).toBe(200);

    await systemPoolFor(databaseOf(env)).query(
      `UPDATE users SET suspended_at = now(), suspension_reason = 'Device test'
       WHERE id = $1`,
      [suspendedInternalUserId],
    );
    const sessionsBefore = await systemPoolFor(databaseOf(env)).query<{ count: string }>(
      `SELECT count(*)::text AS count FROM "session" WHERE "userId" = $1`,
      [suspendedAuthUserId],
    );

    const denied = await redeemDeviceCode(stringField(body, "device_code"));
    expect(denied.status).toBeGreaterThanOrEqual(400);
    expect(denied.status).not.toBe(200);

    const sessionsAfter = await systemPoolFor(databaseOf(env)).query<{ count: string }>(
      `SELECT count(*)::text AS count FROM "session" WHERE "userId" = $1`,
      [suspendedAuthUserId],
    );
    expect(sessionsAfter.rows[0]?.count).toBe(sessionsBefore.rows[0]?.count);
  });
});

describe("existing credential policy", () => {
  it("requires the configured second factor before a CLI session can be approved", async () => {
    const enrollment = await signIn(twoFactorEmail);
    const enable = await authPostJson(
      "/api/auth/two-factor/enable",
      { password: dedicatedPassword },
      { cookie: enrollment.cookie },
    );
    expect(enable.status, "two-factor enrollment").toBe(200);
    const pending = recordOf(await enable.json());
    const totpURI = stringField(pending, "totpURI");
    expect(Array.isArray(pending.backupCodes)).toBe(true);
    const confirmedEnrollment = await authPostJson(
      "/api/auth/two-factor/verify-totp",
      { code: totpCode(totpURI), trustDevice: false },
      { cookie: enrollment.cookie },
    );
    expect(confirmedEnrollment.status, "two-factor confirmation").toBe(200);

    const challenge = await authPostJson("/api/auth/sign-in/email", {
      email: twoFactorEmail,
      password: dedicatedPassword,
    });
    expect(challenge.status, "two-factor challenge").toBe(200);
    expect(recordOf(await challenge.json()).twoFactorRedirect).toBe(true);
    expect(await (await getSessionWithCookie(cookieHeaderFor(challenge))).json()).toBeNull();
    const challengeCookies = cookieHeaderFor(challenge);
    expect(challengeCookies).not.toBe("");

    const { body } = await issueDeviceCode();
    const userCode = stringField(body, "user_code");
    expect((await decideDeviceCode(undefined, "approve", userCode)).status).toBe(401);

    const wrongChallenge = await authPostJson("/api/auth/sign-in/email", {
      email: twoFactorEmail,
      password: dedicatedPassword,
    });
    expect(wrongChallenge.status).toBe(200);
    const rejectedFactor = await authPostJson(
      "/api/auth/two-factor/verify-totp",
      { code: "000000", trustDevice: false },
      { cookie: cookieHeaderFor(wrongChallenge), ip: randomIp() },
    );
    expect(rejectedFactor.status).toBeGreaterThanOrEqual(400);
    expect(await (await getSessionWithCookie(cookieHeaderFor(rejectedFactor))).json()).toBeNull();

    const verified = await authPostJson(
      "/api/auth/two-factor/verify-totp",
      { code: totpCode(totpURI), trustDevice: false },
      { cookie: challengeCookies },
    );
    expect(verified.status, "two-factor verification").toBe(200);
    const cookie = sessionCookiePair(verified);

    expect((await verifyDeviceCode(cookie, userCode)).status).toBe(200);
    expect((await decideDeviceCode(cookie, "approve", userCode)).status).toBe(200);
    const redeemed = await redeemDeviceCode(stringField(body, "device_code"));
    expect(redeemed.status).toBe(200);
    const accessToken = stringField(recordOf(await redeemed.json()), "access_token");
    const deviceSession = await getSessionWithBearer(accessToken);
    expect(deviceSession.status).toBe(200);
    expect(stringField(recordOf(recordOf(await deviceSession.json()).user), "email")).toBe(
      twoFactorEmail,
    );
  });

  it("denies an approved grant when enabling two-factor authentication revokes its browser session", async () => {
    const browser = await signIn(securityEmail);
    const { body } = await issueDeviceCode();
    const userCode = stringField(body, "user_code");
    const deviceCode = stringField(body, "device_code");
    expect((await verifyDeviceCode(browser.cookie, userCode)).status).toBe(200);
    expect((await decideDeviceCode(browser.cookie, "approve", userCode)).status).toBe(200);

    const enrollment = await authPostJson(
      "/api/auth/two-factor/enable",
      { password: dedicatedPassword },
      { cookie: browser.cookie },
    );
    expect(enrollment.status, "two-factor enrollment").toBe(200);
    const enrollmentBody = recordOf(await enrollment.json());
    const totpURI = stringField(enrollmentBody, "totpURI");
    const confirmation = await authPostJson(
      "/api/auth/two-factor/verify-totp",
      { code: totpCode(totpURI), trustDevice: false },
      { cookie: browser.cookie },
    );
    expect(confirmation.status, "two-factor confirmation").toBe(200);
    expect(await (await getSessionWithCookie(browser.cookie)).json()).toBeNull();

    const redemption = await redeemDeviceCode(deviceCode);
    expect(redemption.status).toBe(400);
    expect(await deviceError(redemption)).toMatchObject({ error: "access_denied" });
  });

  it("enforces required mailbox verification before releasing a CLI session", async () => {
    await createDedicatedAccount({
      authUserId: unverifiedAuthUserId,
      email: unverifiedEmail,
      emailVerified: false,
      internalId: unverifiedInternalUserId,
    });
    const browser = await signIn(unverifiedEmail);
    const { body } = await issueDeviceCode();
    const userCode = stringField(body, "user_code");
    expect((await verifyDeviceCode(browser.cookie, userCode)).status).toBe(200);
    expect((await decideDeviceCode(browser.cookie, "approve", userCode)).status).toBe(200);

    const blockedSignIn = await verificationPostJson("/api/auth/sign-in/email", {
      email: unverifiedEmail,
      password: dedicatedPassword,
    });
    expect(blockedSignIn.status).toBe(403);
    expect(await blockedSignIn.json()).toMatchObject({ code: "EMAIL_NOT_VERIFIED" });
    expect(await (await getSessionWithCookie(cookieHeaderFor(blockedSignIn))).json()).toBeNull();

    const sessionsBefore = await systemPoolFor(databaseOf(env)).query<{ count: string }>(
      `SELECT count(*)::text AS count FROM "session" WHERE "userId" = $1`,
      [unverifiedAuthUserId],
    );
    const denied = await verificationPostJson("/api/auth/device/token", {
      client_id: "medias-cli",
      device_code: stringField(body, "device_code"),
      grant_type: "urn:ietf:params:oauth:grant-type:device_code",
    });
    expect(denied.status).toBe(403);
    expect(await deviceError(denied)).toMatchObject({ error: "access_denied" });
    const sessionsAfter = await systemPoolFor(databaseOf(env)).query<{ count: string }>(
      `SELECT count(*)::text AS count FROM "session" WHERE "userId" = $1`,
      [unverifiedAuthUserId],
    );
    expect(sessionsAfter.rows[0]?.count).toBe(sessionsBefore.rows[0]?.count);
  });

  it("revokes an issued CLI session when the existing security policy revokes sessions", async () => {
    const browser = await signIn(securityEmail);
    const { body } = await issueDeviceCode();
    const userCode = stringField(body, "user_code");
    expect((await verifyDeviceCode(browser.cookie, userCode)).status).toBe(200);
    expect((await decideDeviceCode(browser.cookie, "approve", userCode)).status).toBe(200);
    const redeemed = await redeemDeviceCode(stringField(body, "device_code"));
    expect(redeemed.status).toBe(200);
    const accessToken = stringField(recordOf(await redeemed.json()), "access_token");
    const sessionResponse = await getSessionWithBearer(accessToken);
    expect(sessionResponse.status).toBe(200);
    const jwt = sessionResponse.headers.get("set-auth-jwt");
    expect(jwt).toBeTruthy();
    expect((await tenantRequest("/api/v1/posts", `Bearer ${jwt}`)).status).toBe(200);

    const changed = await authPostJson(
      "/api/auth/change-password",
      {
        currentPassword: dedicatedPassword,
        newPassword: crypto.randomUUID(),
        revokeOtherSessions: true,
      },
      { cookie: browser.cookie },
    );
    expect(changed.status, "password change").toBe(200);

    const revokedSession = await getSessionWithBearer(accessToken);
    expect(revokedSession.status).toBe(200);
    expect(await revokedSession.json()).toBeNull();
    expect((await tenantRequest("/api/v1/posts", `Bearer ${jwt}`)).status).toBe(401);
    expect(await (await getSessionWithCookie(browser.cookie)).json()).toBeNull();
  });
});

describe("distributed device abuse controls", () => {
  it("returns retryable HTTP outcomes for code-issuance and token-polling abuse", async () => {
    const codeIp = randomIp();
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const issued = await issueDeviceCode({ ip: codeIp });
      expect(issued.response.status, `code attempt ${attempt}`).toBe(200);
    }
    const limitedCode = await issueDeviceCode({ ip: codeIp });
    expect(limitedCode.response.status).toBe(429);
    const retryAfter = Number(limitedCode.response.headers.get("retry-after"));
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(600);

    const deviceIp = randomIp();
    const firstCode = await issueDeviceCode({ ip: deviceIp });
    const firstPoll = await redeemDeviceCode(stringField(firstCode.body, "device_code"), {
      ip: deviceIp,
    });
    expect(firstPoll.status).toBe(400);
    expect(await deviceError(firstPoll)).toMatchObject({ error: "authorization_pending" });
    const tooFast = await redeemDeviceCode(stringField(firstCode.body, "device_code"), {
      ip: deviceIp,
    });
    expect(tooFast.status).toBe(400);
    expect(await deviceError(tooFast)).toMatchObject({ error: "slow_down" });
    expect(Number(tooFast.headers.get("retry-after"))).toBeGreaterThan(0);

    const secondCode = await issueDeviceCode({ ip: deviceIp });
    const otherDevice = await redeemDeviceCode(stringField(secondCode.body, "device_code"), {
      ip: deviceIp,
    });
    expect(otherDevice.status).toBe(400);
    expect(await deviceError(otherDevice)).toMatchObject({ error: "authorization_pending" });
  });
  it("counts per-device throttled polls against the caller ceiling before a new code can allocate a bucket", async () => {
    const ip = randomIp();
    const { body } = await issueDeviceCode({ ip });
    const deviceCode = stringField(body, "device_code");
    const first = await redeemDeviceCode(deviceCode, { ip });
    expect(await deviceError(first)).toMatchObject({ error: "authorization_pending" });

    await systemPoolFor(databaseOf(env)).query(
      `UPDATE auth_rate_limits
       SET attempt_count = 117
       WHERE action = 'device-token'
         AND subject LIKE 'ip:%'
         AND window_start = date_bin(INTERVAL '60 seconds', now(), 'epoch')`,
    );

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const throttled = await redeemDeviceCode(deviceCode, { ip });
      expect(throttled.status).toBe(400);
      expect(await deviceError(throttled)).toMatchObject({ error: "slow_down" });
    }

    const distinctCode = await redeemDeviceCode(`unknown-${crypto.randomUUID()}`, { ip });
    expect(distinctCode.status).toBe(400);
    expect(await deviceError(distinctCode)).toMatchObject({ error: "slow_down" });
    expect(Number(distinctCode.headers.get("retry-after"))).toBeGreaterThan(0);
  });
});

describe("installation origin policy", () => {
  it("fails closed on a non-loopback plaintext installation origin", async () => {
    await expect(
      authFor({
        ...env,
        APP_URL: "http://insecure.example",
        ENVIRONMENT: "staging",
      }),
    ).rejects.toThrow(/HTTPS/);
  });

  it("allows plain HTTP only for loopback installation origins", () => {
    expect(applicationOrigin({ ...env, APP_URL: "http://127.0.0.1:8787" })).toBe(
      "http://127.0.0.1:8787",
    );
    expect(
      applicationOrigin({
        ...env,
        APP_URL: "http://localhost:8080",
        ENVIRONMENT: "staging",
      }),
    ).toBe("http://localhost:8080");
    expect(() => applicationOrigin({ ...env, APP_URL: "http://auth.test" })).toThrow(/HTTPS/);
    expect(() =>
      applicationOrigin({
        ...env,
        APP_URL: "http://insecure.example",
        ENVIRONMENT: "local",
      }),
    ).toThrow(/HTTPS/);
  });
});
