import { authJwtGeneration, captureAuthJwt, clearAuthJwt } from "./auth-token";
import { getApiBaseUrl } from "./env";
import { readActiveLanguage } from "./i18n";

export interface AuthUser {
  email: string;
  emailVerified?: boolean;
  id: string;
  image?: string | null;
  name?: string | null;
  twoFactorEnabled?: boolean;
}

interface AuthSession {
  expiresAt: string | Date;
  id: string;
  impersonatedBy?: string | null;
  token?: string;
  userId: string;
}

interface AuthSessionResult {
  session: AuthSession;
  user: AuthUser;
}

interface AuthTokenResult {
  token?: string | null;
  user?: AuthUser;
  twoFactorRedirect?: boolean;
}

function isObject(value: unknown): value is object {
  return value !== null && typeof value === "object";
}

function optionalBoolean(value: unknown): value is boolean | undefined {
  return value === undefined || typeof value === "boolean";
}

function optionalNullableString(value: unknown): value is string | null | undefined {
  return value === undefined || value === null || typeof value === "string";
}

function optionalString(value: unknown): value is string | undefined {
  return value === undefined || typeof value === "string";
}

function isAuthUser(value: unknown): value is AuthUser {
  if (
    !isObject(value) ||
    !("email" in value) ||
    typeof value.email !== "string" ||
    !("id" in value) ||
    typeof value.id !== "string"
  ) {
    return false;
  }
  if ("emailVerified" in value && !optionalBoolean(value.emailVerified)) return false;
  if ("image" in value && !optionalNullableString(value.image)) return false;
  if ("name" in value && !optionalNullableString(value.name)) return false;
  if ("twoFactorEnabled" in value && !optionalBoolean(value.twoFactorEnabled)) return false;
  return true;
}

function isAuthSession(value: unknown): value is AuthSession {
  if (
    !isObject(value) ||
    !("expiresAt" in value) ||
    typeof value.expiresAt !== "string" ||
    !("id" in value) ||
    typeof value.id !== "string" ||
    !("userId" in value) ||
    typeof value.userId !== "string"
  ) {
    return false;
  }
  if ("impersonatedBy" in value && !optionalNullableString(value.impersonatedBy)) return false;
  if ("token" in value && !optionalString(value.token)) return false;
  return true;
}

function isAuthSessionResult(value: unknown): value is AuthSessionResult {
  return (
    isObject(value) &&
    "session" in value &&
    isAuthSession(value.session) &&
    "user" in value &&
    isAuthUser(value.user)
  );
}

function isAuthTokenResult(value: unknown): value is AuthTokenResult {
  if (!isObject(value)) return false;
  if ("token" in value && !optionalNullableString(value.token)) return false;
  if ("twoFactorRedirect" in value && !optionalBoolean(value.twoFactorRedirect)) return false;
  if ("user" in value && value.user !== undefined && !isAuthUser(value.user)) return false;
  return true;
}

function authUserFrom(user: AuthUser): AuthUser {
  const result: AuthUser = { email: user.email, id: user.id };
  if (user.emailVerified !== undefined) result.emailVerified = user.emailVerified;
  if (user.image !== undefined) result.image = user.image;
  if (user.name !== undefined) result.name = user.name;
  if (user.twoFactorEnabled !== undefined) result.twoFactorEnabled = user.twoFactorEnabled;
  return result;
}

function authSessionFrom(session: AuthSession): AuthSession {
  const result: AuthSession = {
    expiresAt: session.expiresAt,
    id: session.id,
    userId: session.userId,
  };
  if (session.impersonatedBy !== undefined) result.impersonatedBy = session.impersonatedBy;
  if (session.token !== undefined) result.token = session.token;
  return result;
}

function authSessionResultFrom(result: AuthSessionResult): AuthSessionResult {
  return { session: authSessionFrom(result.session), user: authUserFrom(result.user) };
}

function authTokenResultFrom(result: AuthTokenResult): AuthTokenResult {
  const parsed: AuthTokenResult = {};
  if (result.token !== undefined) parsed.token = result.token;
  if (result.twoFactorRedirect !== undefined) parsed.twoFactorRedirect = result.twoFactorRedirect;
  if (result.user !== undefined) parsed.user = authUserFrom(result.user);
  return parsed;
}

interface AuthErrorBody {
  code?: string;
  error?: { code?: string; message?: string };
  message?: string;
}

function isAuthErrorBody(value: unknown): value is AuthErrorBody {
  if (!isObject(value)) return false;
  if ("code" in value && !optionalString(value.code)) return false;
  if ("message" in value && !optionalString(value.message)) return false;
  if ("error" in value && value.error !== undefined) {
    if (!isObject(value.error)) return false;
    if ("code" in value.error && !optionalString(value.error.code)) return false;
    if ("message" in value.error && !optionalString(value.error.message)) return false;
  }
  return true;
}

export class AuthRequestError extends Error {
  readonly code: string | undefined;
  readonly retryAfterSeconds: number | undefined;
  readonly status: number;

  constructor(
    message: string,
    options: { code?: string | undefined; retryAfterSeconds?: number | undefined; status: number },
  ) {
    super(message);
    this.name = "AuthRequestError";
    this.code = options.code;
    this.retryAfterSeconds = options.retryAfterSeconds;
    this.status = options.status;
  }
}

function retryAfterSeconds(header: string | null): number | undefined {
  if (!header) return undefined;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds);
  const date = Date.parse(header);
  if (Number.isNaN(date)) return undefined;
  return Math.max(0, Math.ceil((date - Date.now()) / 1000));
}

interface SignInCredentials {
  email: string;
  password: string;
}

interface SignUpCredentials extends SignInCredentials {
  name: string;
  setupSecret?: string;
  invitationToken?: string;
  workspaceName?: string;
}

async function parseAuthError(response: Response): Promise<Error> {
  const fallback = `Authentication request failed with status ${response.status}`;
  const details = {
    retryAfterSeconds: retryAfterSeconds(
      response.headers.get("Retry-After") ?? response.headers.get("X-Retry-After"),
    ),
    status: response.status,
  };
  try {
    const body: unknown = await response.json();
    if (isAuthErrorBody(body)) {
      const message = body.message || body.error?.message;
      const code = body.code || body.error?.code;
      if (message) return new AuthRequestError(message, { ...details, code });
    }
    return new AuthRequestError(fallback, details);
  } catch {
    return new AuthRequestError(fallback, details);
  }
}

function authFetch(path: string, init: RequestInit): Promise<Response> {
  return fetch(`${getApiBaseUrl()}/api/auth/${path}`, { ...init, credentials: "include" });
}

function postAuthJson(
  path: string,
  body: object,
  headers: Record<string, string> = {},
): Promise<Response> {
  return authFetch(path, {
    body: JSON.stringify(body),
    headers: {
      "Content-Type": "application/json",
      "X-Medias-Language": readActiveLanguage(),
      ...headers,
    },
    method: "POST",
  });
}

async function requireOk(response: Response): Promise<Response> {
  if (!response.ok) throw await parseAuthError(response);
  return response;
}

async function getSession(): Promise<AuthSessionResult | null> {
  const generation = authJwtGeneration();
  const response = await requireOk(
    await authFetch("get-session", { headers: { Accept: "application/json" }, method: "GET" }),
  );
  captureAuthJwt(response, generation);
  const body: unknown = await response.json();
  if (!isAuthSessionResult(body)) {
    clearAuthJwt(generation);
    return null;
  }
  return authSessionResultFrom(body);
}

function requestDeviceAuthorization(
  endpoint: "device" | "device/approve" | "device/code" | "device/deny",
  init: RequestInit,
  query?: URLSearchParams,
): Promise<Response> {
  const search = query?.toString();
  return authFetch(`${endpoint}${search ? `?${search}` : ""}`, init);
}

async function signInEmail(credentials: SignInCredentials): Promise<AuthTokenResult> {
  const response = await requireOk(await postAuthJson("sign-in/email", credentials));
  const body: unknown = await response.json();
  if (!isAuthTokenResult(body)) throw new Error("Invalid authentication response.");
  return authTokenResultFrom(body);
}

async function signUpEmail({
  setupSecret,
  invitationToken,
  workspaceName,
  ...credentials
}: SignUpCredentials): Promise<AuthTokenResult> {
  const callbackURL = invitationToken
    ? `${window.location.origin}/invitations/accept?token=${encodeURIComponent(invitationToken)}`
    : `${window.location.origin}/sign-in?verified=1${setupSecret ? "" : "&redirect=%2Fwelcome"}`;
  const response = await requireOk(
    await postAuthJson(
      "sign-up/email",
      {
        ...credentials,
        callbackURL,
        ...(workspaceName ? { workspace_name: workspaceName } : {}),
      },
      {
        ...(setupSecret ? { "X-Setup-Secret": setupSecret } : {}),
        ...(invitationToken ? { "X-Invitation-Token": invitationToken } : {}),
      },
    ),
  );
  const body: unknown = await response.json();
  if (!isAuthTokenResult(body)) throw new Error("Invalid authentication response.");
  return authTokenResultFrom(body);
}

// Trades the single-use operator link for a browser session on this host.
async function acceptImpersonation(token: string): Promise<void> {
  await requireOk(await postAuthJson("impersonation/accept", { token }));
  clearAuthJwt();
}

async function signOut(): Promise<void> {
  try {
    await postAuthJson("sign-out", {});
  } finally {
    clearAuthJwt();
  }
}

async function requestPasswordReset(params: { email: string }): Promise<void> {
  await requireOk(
    await postAuthJson("request-password-reset", {
      ...params,
      redirectTo: `${window.location.origin}/sign-in?recovery=1`,
    }),
  );
}

async function resetPassword(params: { newPassword: string; token: string }): Promise<void> {
  await requireOk(await postAuthJson("reset-password", params));
}

async function changePassword(params: {
  currentPassword: string;
  newPassword: string;
}): Promise<void> {
  await requireOk(await postAuthJson("change-password", { ...params, revokeOtherSessions: true }));
}

export type DeploymentMode = "selfhost" | "cloud";

export interface SetupStatus {
  initialized: boolean;
  deploymentMode: DeploymentMode;
}

function isSetupStatus(value: unknown): value is SetupStatus {
  return (
    isObject(value) &&
    "initialized" in value &&
    typeof value.initialized === "boolean" &&
    "deploymentMode" in value &&
    (value.deploymentMode === "selfhost" || value.deploymentMode === "cloud")
  );
}

async function setupStatus(): Promise<SetupStatus> {
  const response = await requireOk(await authFetch("setup-status", { cache: "no-store" }));
  const data: unknown = await response.json();
  if (!isSetupStatus(data)) {
    throw new Error("Invalid installation status. Try again.");
  }
  return { initialized: data.initialized, deploymentMode: data.deploymentMode };
}

async function resendVerification(email: string): Promise<void> {
  await requireOk(
    await postAuthJson("send-verification-email", {
      email,
      callbackURL: `${window.location.origin}/sign-in?verified=1`,
    }),
  );
}

async function verifySecondFactor(code: string, backup = false): Promise<void> {
  const path = backup ? "verify-backup-code" : "verify-totp";
  await requireOk(await postAuthJson(`two-factor/${path}`, { code, trustDevice: false }));
}

function validatedTotpUri(value: string): string {
  const uri = new URL(value);
  if (uri.protocol !== "otpauth:" || uri.hostname !== "totp" || !uri.searchParams.get("secret")) {
    throw new Error("Invalid authenticator enrollment.");
  }
  return uri.href;
}

interface TwoFactorManagementResult {
  backupCodes?: string[];
  totpURI?: string;
}

function isNonEmptyStringArray(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((code): code is string => typeof code === "string")
  );
}

async function manageTwoFactor(
  action: "enable" | "disable" | "generate-backup-codes",
  password: string,
): Promise<TwoFactorManagementResult> {
  const response = await requireOk(await postAuthJson(`two-factor/${action}`, { password }));
  if (action === "disable") clearAuthJwt();
  const data: unknown = await response.json();
  if (!isObject(data)) throw new Error("Invalid security response.");
  const rawTotpURI = "totpURI" in data ? data.totpURI : undefined;
  const validTotpURI = optionalString(rawTotpURI) ? rawTotpURI : undefined;
  const totpURI = validTotpURI === undefined ? undefined : validatedTotpUri(validTotpURI);
  const rawBackupCodes = "backupCodes" in data ? data.backupCodes : undefined;
  const backupCodes = isNonEmptyStringArray(rawBackupCodes) ? rawBackupCodes : undefined;
  if (action !== "disable" && (!backupCodes || (action === "enable" && !totpURI))) {
    throw new Error("Incomplete authenticator enrollment.");
  }
  return {
    ...(totpURI === undefined ? {} : { totpURI }),
    ...(backupCodes === undefined ? {} : { backupCodes }),
  };
}

export const authClient = {
  acceptImpersonation,
  requestDeviceAuthorization,
  changePassword,
  requestPasswordReset,
  getSession,
  resetPassword,
  signInEmail,
  signOut,
  signUpEmail,
  setupStatus,
  resendVerification,
  verifySecondFactor,
  manageTwoFactor,
};
