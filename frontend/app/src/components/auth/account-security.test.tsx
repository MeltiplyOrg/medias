// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw/http";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, expect, it } from "vite-plus/test";

import { I18nProvider } from "@/lib/i18n";
import { applyAuthJwt, captureAuthJwt, clearAuthJwt } from "@/lib/auth-token";
import { renderTestRoutes } from "@/test/router";

import { AccountSecurity } from "./account-security";
import { AppAuthProvider } from "./auth-provider";
import { RequireAuth } from "./require-auth";

function SecurityRoute(): React.ReactElement {
  return (
    <I18nProvider>
      <AppAuthProvider>
        <RequireAuth>
          <AccountSecurity />
        </RequireAuth>
      </AppAuthProvider>
    </I18nProvider>
  );
}

const requests: string[] = [];
let twoFactorEnabled = false;
let sessionReads = 0;
let trackSessionReads = false;

const server = setupServer(
  http.post("*/__frontend-telemetry", () => new HttpResponse(null, { status: 204 })),
  http.get("*/api/v1/api-keys", () =>
    HttpResponse.json({ items: [], grantable_permissions: ["content:read"], has_more: false }),
  ),
  http.get("*/api/auth/get-session", () => {
    if (trackSessionReads) requests.push("get-session");
    sessionReads += 1;
    return HttpResponse.json(
      {
        session: { expiresAt: "2099-01-01T00:00:00.000Z", id: "session-1", userId: "user-1" },
        user: { email: "owner@example.test", id: "user-1", twoFactorEnabled },
      },
      { headers: { "set-auth-jwt": `session-jwt-${sessionReads}` } },
    );
  }),
  http.post("*/api/auth/two-factor/enable", () => {
    requests.push("enable");
    return HttpResponse.json({
      backupCodes: ["backup-one", "backup-two"],
      totpURI: "otpauth://totp/Medias:owner?secret=ABC",
    });
  }),
  http.post("*/api/auth/two-factor/disable", () => {
    requests.push("disable");
    return HttpResponse.json({});
  }),
  http.post("*/api/auth/two-factor/verify-totp", () => {
    requests.push("verify");
    return HttpResponse.json({});
  }),
  http.post("*/api/auth/change-password", () => {
    requests.push("change-password");
    return HttpResponse.json({});
  }),
  http.post("*/api/auth/sign-out", () => {
    requests.push("sign-out");
    return HttpResponse.json({});
  }),
);

beforeAll(() => {
  server.listen({ onUnhandledFrame: "error" });
});

afterEach(() => {
  cleanup();
  server.resetHandlers();
  requests.length = 0;
  sessionReads = 0;
  trackSessionReads = false;
  twoFactorEnabled = false;
  clearAuthJwt();
});

afterAll(() => {
  server.close();
});

async function renderSecurity() {
  const rendered = await renderTestRoutes(
    [
      { component: SecurityRoute, path: "/settings" },
      { component: () => <div>sign-in route</div>, path: "/sign-in" },
    ],
    ["/settings?section=security"],
  );
  await waitFor(() => expect(screen.getByLabelText("Current password")).toBeVisible());
  return rendered;
}

function enterCurrentPassword() {
  fireEvent.change(screen.getByLabelText("Current password"), {
    target: { value: "current-pass" },
  });
}

async function startEnrollment() {
  enterCurrentPassword();
  fireEvent.click(screen.getByRole("button", { name: "Set up authenticator" }));
  await waitFor(() => expect(screen.getByLabelText("Authenticator setup key")).toBeVisible());
}

function submitPasswordChange() {
  const button = screen.getByRole("button", { name: "Change password and sign out" });
  const form = button.closest("form");
  if (!form) throw new Error("password form missing");
  fireEvent.submit(form);
}

it("never retries uncertain key issuance and refreshes metadata for recovery", async () => {
  const bodies: unknown[] = [];
  const authorizations: (string | null)[] = [];
  const item = {
    id: "7677371e-8b58-4d80-b8b6-e3fc11225f2b",
    name: "Report",
    state: "active",
    permissions: ["content:read"],
    effective_permissions: ["content:read"],
    created_at: "2026-01-01T12:00:00Z",
    expires_at: "2026-04-01T12:00:00Z",
  };
  server.use(
    http.get("*/api/v1/api-keys", () =>
      HttpResponse.json({
        items: bodies.length ? [item] : [],
        grantable_permissions: ["content:read", "content:write"],
        has_more: false,
      }),
    ),
    http.post("*/api/v1/api-keys", async ({ request }) => {
      authorizations.push(request.headers.get("Authorization"));
      bodies.push(await request.json());
      return HttpResponse.error();
    }),
  );
  await renderSecurity();
  fireEvent.click(await screen.findByRole("button", { name: "Create API key" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Create API key" }));
  expect(dialog.getByLabelText("Read content")).toBeChecked();
  expect(dialog.getByLabelText("Edit content")).not.toBeChecked();
  fireEvent.change(dialog.getByLabelText("Name"), { target: { value: item.name } });
  fireEvent.change(dialog.getByLabelText("Current password"), {
    target: { value: "current-pass" },
  });
  fireEvent.click(dialog.getByRole("button", { name: "Create API key" }));
  expect(
    await dialog.findByText("Check the list and revoke any new key before trying again."),
  ).toBeVisible();
  expect(dialog.queryByRole("button", { name: "Create API key" })).not.toBeInTheDocument();
  fireEvent.click(dialog.getByRole("button", { name: "Done" }));
  expect(await screen.findByText(item.id)).toBeVisible();
  await waitFor(() => expect(screen.getByRole("button", { name: "Create API key" })).toHaveFocus());
  expect(bodies).toEqual([
    expect.objectContaining({
      name: item.name,
      permissions: item.permissions,
      current_password: "current-pass",
    }),
  ]);
  expect(authorizations).toEqual([expect.stringMatching(/^Bearer session-jwt-/)]);
});

it("blocks navigation and reload while issuing a key and while the one-time secret is visible", async () => {
  let resolveIssue: (() => void) | undefined;
  const issueGate = new Promise<void>((resolve) => {
    resolveIssue = resolve;
  });
  const id = "7677371e-8b58-4d80-b8b6-e3fc11225f2b";
  const issuedSecret = ["mlt", "key", id].join("_") + "." + "a".repeat(64);
  server.use(
    http.post("*/api/v1/api-keys", async () => {
      await issueGate;
      return HttpResponse.json(
        {
          key: {
            id,
            name: "Deploy",
            state: "active",
            permissions: ["content:read"],
            effective_permissions: ["content:read"],
            created_at: "2026-01-01T12:00:00Z",
            expires_at: "2026-12-31T12:00:00Z",
            revoked_at: null,
          },
          secret: issuedSecret,
        },
        { status: 201 },
      );
    }),
  );

  const { router } = await renderSecurity();
  fireEvent.click(await screen.findByRole("button", { name: "Create API key" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Create API key" }));
  fireEvent.change(dialog.getByLabelText("Name"), { target: { value: "Deploy" } });
  fireEvent.change(dialog.getByLabelText("Current password"), {
    target: { value: "current-pass" },
  });
  fireEvent.click(dialog.getByRole("button", { name: "Create API key" }));

  await waitFor(() =>
    expect(dialog.getByRole("button", { name: "Create API key" })).toBeDisabled(),
  );
  const unloadDuringIssue = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(unloadDuringIssue);
  expect(unloadDuringIssue.defaultPrevented).toBe(true);

  void router.navigate({ to: "/sign-in" });
  expect(
    await dialog.findByText(
      "Finish or cancel the current security action before leaving this section.",
    ),
  ).toBeVisible();
  expect(router.state.location.pathname).toBe("/settings");

  resolveIssue?.();
  expect(await dialog.findByText(issuedSecret)).toBeVisible();

  const unloadWhileRevealed = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(unloadWhileRevealed);
  expect(unloadWhileRevealed.defaultPrevented).toBe(true);

  void router.navigate({ to: "/sign-in" });
  expect(
    await dialog.findByText(
      "Finish or cancel the current security action before leaving this section.",
    ),
  ).toBeVisible();
  expect(router.state.location.pathname).toBe("/settings");
  expect(dialog.getByText(issuedSecret)).toBeVisible();

  fireEvent.click(dialog.getByRole("button", { name: "Done" }));
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Create API key" })).toBeNull());

  const unloadAfterDone = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(unloadAfterDone);
  expect(unloadAfterDone.defaultPrevented).toBe(false);

  await router.navigate({ to: "/sign-in" });
  await waitFor(() => expect(screen.getByText("sign-in route")).toBeVisible());
});

it("surfaces server 422 validation messages when key creation fails validation", async () => {
  const sentBodies: unknown[] = [];
  server.use(
    http.post("*/api/v1/api-keys", async ({ request }) => {
      sentBodies.push(await request.json());
      return HttpResponse.json(
        {
          error: {
            code: "validation_error",
            details: [],
            message: "Expiration must be within the next 365 days.",
            request_id: "req-422",
            retryable: false,
          },
        },
        { status: 422 },
      );
    }),
  );

  await renderSecurity();
  fireEvent.click(await screen.findByRole("button", { name: "Create API key" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Create API key" }));
  fireEvent.change(dialog.getByLabelText("Name"), { target: { value: "Max lifetime" } });
  fireEvent.change(dialog.getByLabelText("Lifetime in days (1–365)"), {
    target: { value: "365" },
  });
  fireEvent.change(dialog.getByLabelText("Current password"), {
    target: { value: "current-pass" },
  });
  fireEvent.click(dialog.getByRole("button", { name: "Create API key" }));

  expect(await dialog.findByText("Expiration must be within the next 365 days.")).toBeVisible();
  expect(sentBodies).toHaveLength(1);
});

it("blocks key submission with zero permissions and maps issuance API errors", async () => {
  const responses = [
    {
      body: {
        error: {
          code: "reauthentication_failed",
          details: [],
          message: "Current password is incorrect.",
          request_id: "req-reauth",
          retryable: false,
        },
      },
      status: 403,
    },
    {
      body: {
        error: {
          code: "api_key_limit",
          details: [],
          message: "Revoke an active key before creating another.",
          request_id: "req-limit",
          retryable: false,
        },
      },
      status: 409,
    },
    {
      body: {
        error: {
          code: "forbidden_role",
          details: [],
          message: "Cannot grant the selected permissions.",
          request_id: "req-role",
          retryable: false,
        },
      },
      status: 403,
    },
  ] as const;
  let attempts = 0;
  server.use(
    http.post("*/api/v1/api-keys", () => {
      const next = responses[attempts++];
      return HttpResponse.json(next.body, { status: next.status });
    }),
  );

  await renderSecurity();
  fireEvent.click(await screen.findByRole("button", { name: "Create API key" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Create API key" }));

  fireEvent.change(dialog.getByLabelText("Name"), { target: { value: "Deploy key" } });
  fireEvent.change(dialog.getByLabelText("Current password"), {
    target: { value: "current-pass" },
  });
  fireEvent.click(dialog.getByLabelText("Read content"));
  fireEvent.click(dialog.getByRole("button", { name: "Create API key" }));
  expect(await dialog.findByText("Select at least one permission.")).toBeVisible();
  expect(attempts).toBe(0);

  fireEvent.click(dialog.getByLabelText("Read content"));
  for (const expectedMessage of [
    "Incorrect password.",
    "20 active keys. Revoke a key first.",
    "Could not create key. Check permissions and try later.",
  ]) {
    fireEvent.change(dialog.getByLabelText("Current password"), {
      target: { value: "current-pass" },
    });
    fireEvent.click(dialog.getByRole("button", { name: "Create API key" }));
    expect(await dialog.findByText(expectedMessage)).toBeVisible();
    expect(dialog.getByLabelText("Current password")).toHaveValue("");
  }
  expect(attempts).toBe(3);
});

it("clears the revealed API key secret and closes the dialog on pagehide", async () => {
  const id = "7677371e-8b58-4d80-b8b6-e3fc11225f2c";
  const issuedSecret = ["mlt", "key", id].join("_") + "." + "b".repeat(64);
  server.use(
    http.post("*/api/v1/api-keys", () =>
      HttpResponse.json(
        {
          key: {
            created_at: "2026-01-01T12:00:00Z",
            effective_permissions: ["content:read"],
            expires_at: "2026-12-31T12:00:00Z",
            id,
            name: "Ephemeral",
            permissions: ["content:read"],
            revoked_at: null,
            state: "active",
          },
          secret: issuedSecret,
        },
        { status: 201 },
      ),
    ),
  );

  await renderSecurity();
  fireEvent.click(await screen.findByRole("button", { name: "Create API key" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Create API key" }));
  fireEvent.change(dialog.getByLabelText("Name"), { target: { value: "Ephemeral" } });
  fireEvent.change(dialog.getByLabelText("Current password"), {
    target: { value: "current-pass" },
  });
  fireEvent.click(dialog.getByRole("button", { name: "Create API key" }));
  expect(await dialog.findByText(issuedSecret)).toBeVisible();

  window.dispatchEvent(new Event("pagehide"));
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Create API key" })).toBeNull());
  expect(screen.queryByText(issuedSecret)).toBeNull();
});

it("recovers from list failures, renders all key states, paginates, and handles revoke cancel, failure, and success", async () => {
  const activeKey = {
    created_at: "2026-01-01T12:00:00Z",
    effective_permissions: [] as string[],
    expires_at: "2026-12-31T12:00:00Z",
    id: "7677371e-8b58-4d80-b8b6-e3fc11225f21",
    name: "Downgraded key",
    permissions: ["content:write"],
    revoked_at: null,
    state: "active",
  };
  const expiredKey = {
    created_at: "2025-01-01T12:00:00Z",
    effective_permissions: [] as string[],
    expires_at: "2025-04-01T12:00:00Z",
    id: "7677371e-8b58-4d80-b8b6-e3fc11225f22",
    name: "Old key",
    permissions: ["content:read"],
    revoked_at: null,
    state: "expired",
  };
  const pageTwoKey = {
    created_at: "2025-06-01T12:00:00Z",
    effective_permissions: ["content:read"],
    expires_at: "2026-12-31T12:00:00Z",
    id: "7677371e-8b58-4d80-b8b6-e3fc11225f23",
    name: "Page two key",
    permissions: ["content:read"],
    revoked_at: null as string | null,
    state: "active",
  };
  let listCalls = 0;
  let revokeCalls = 0;
  const requestedOffsets: string[] = [];

  server.use(
    http.get("*/api/v1/api-keys", ({ request }) => {
      listCalls += 1;
      const offset = new URL(request.url).searchParams.get("offset") ?? "0";
      requestedOffsets.push(offset);
      if (listCalls === 1) return HttpResponse.json({ message: "boom" }, { status: 500 });
      if (offset === "20") {
        return HttpResponse.json({
          grantable_permissions: ["content:read"],
          has_more: false,
          items: [pageTwoKey],
        });
      }
      return HttpResponse.json({
        grantable_permissions: ["content:read"],
        has_more: true,
        items: [activeKey, expiredKey],
      });
    }),
    http.delete("*/api/v1/api-keys/:id", () => {
      revokeCalls += 1;
      if (revokeCalls === 1) return HttpResponse.json({ message: "try again" }, { status: 500 });
      pageTwoKey.state = "revoked";
      pageTwoKey.effective_permissions = [];
      pageTwoKey.revoked_at = "2026-06-01T12:00:00Z";
      return new HttpResponse(null, { status: 204 });
    }),
  );

  await renderSecurity();
  const region = within(screen.getByRole("region", { name: "API keys" }));
  fireEvent.click(await region.findByRole("button", { name: "Try again" }));

  const activeArticle = (await region.findByText(/Downgraded key · Active/)).closest("article")!;
  expect(within(activeArticle).getByText("Effective permissions: —")).toBeVisible();
  expect(within(activeArticle).getByRole("button", { name: "Revoke key" })).toBeVisible();

  const expiredArticle = region.getByText(/Old key · Expired/).closest("article")!;
  expect(within(expiredArticle).queryByRole("button", { name: "Revoke key" })).toBeNull();

  fireEvent.click(region.getByRole("button", { name: "Next" }));
  const pageTwoArticle = (await region.findByText(/Page two key · Active/)).closest("article")!;
  expect(region.getByRole("button", { name: "Previous" })).toBeVisible();

  fireEvent.click(within(pageTwoArticle).getByRole("button", { name: "Revoke key" }));
  const cancelDialog = within(await screen.findByRole("alertdialog"));
  fireEvent.click(cancelDialog.getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(revokeCalls).toBe(0);

  fireEvent.click(within(pageTwoArticle).getByRole("button", { name: "Revoke key" }));
  const confirmDialog = within(await screen.findByRole("alertdialog"));
  fireEvent.click(confirmDialog.getByRole("button", { name: "Revoke key" }));
  expect(await confirmDialog.findByText("Could not revoke key. Try again.")).toBeVisible();

  fireEvent.click(confirmDialog.getByRole("button", { name: "Revoke key" }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());

  const revokedArticle = (await region.findByText(/Page two key · Revoked/)).closest("article")!;
  expect(within(revokedArticle).queryByRole("button", { name: "Revoke key" })).toBeNull();
  expect(requestedOffsets.at(-1)).toBe("20");

  fireEvent.click(region.getByRole("button", { name: "Previous" }));
  expect(await region.findByText(/Downgraded key · Active/)).toBeVisible();
  expect(requestedOffsets.at(-1)).toBe("0");
});

it("keeps the user signed in after canceling authenticator enrollment", async () => {
  const { router } = await renderSecurity();
  await startEnrollment();
  captureAuthJwt(new Response(null, { headers: { "set-auth-jwt": "stale-session-jwt" } }));
  trackSessionReads = true;
  requests.length = 0;

  fireEvent.click(screen.getByRole("button", { name: "Cancel enrollment" }));

  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Set up authenticator" })).toBeVisible(),
  );
  expect(screen.queryByText("sign-in route")).toBeNull();
  expect(router.state.location.pathname).toBe("/settings");
  expect(requests).toEqual(["disable", "get-session"]);
  const headers = new Headers();
  applyAuthJwt(headers);
  expect(headers.get("Authorization")).toBe("Bearer session-jwt-2");
});

it("keeps enrollment available and reports an error when canceling fails", async () => {
  server.use(
    http.post("*/api/auth/two-factor/disable", () => {
      requests.push("disable");
      return HttpResponse.json({ message: "Could not cancel enrollment." }, { status: 500 });
    }),
  );
  const { router } = await renderSecurity();
  await startEnrollment();

  fireEvent.click(screen.getByRole("button", { name: "Cancel enrollment" }));

  await waitFor(() => expect(screen.getByText("Could not cancel enrollment.")).toBeVisible());
  expect(screen.getByLabelText("Authenticator setup key")).toBeVisible();
  expect(screen.queryByText("sign-in route")).toBeNull();
  expect(router.state.location.pathname).toBe("/settings");
  expect(requests).toEqual(["enable", "disable"]);
});

it("shows and hides each password field without changing its value", async () => {
  await renderSecurity();
  const current = screen.getByLabelText("Current password");
  const next = screen.getByLabelText("New password");
  const confirmation = screen.getByLabelText("Confirm new password");
  fireEvent.change(current, { target: { value: "current-pass" } });
  fireEvent.change(next, { target: { value: "next-pass" } });
  fireEvent.change(confirmation, { target: { value: "next-pass" } });
  const toggles = screen.getAllByRole("button", { name: "Show password" });

  expect(toggles).toHaveLength(3);
  for (const toggle of toggles) fireEvent.click(toggle);

  expect(current).toHaveAttribute("type", "text");
  expect(next).toHaveAttribute("type", "text");
  expect(confirmation).toHaveAttribute("type", "text");
  expect(current).toHaveValue("current-pass");
  expect(next).toHaveValue("next-pass");
  expect(confirmation).toHaveValue("next-pass");
});

it("blocks a mismatched password confirmation without sending a request", async () => {
  await renderSecurity();
  enterCurrentPassword();
  fireEvent.change(screen.getByLabelText("New password"), {
    target: { value: "next-password" },
  });
  fireEvent.change(screen.getByLabelText("Confirm new password"), {
    target: { value: "different-password" },
  });

  submitPasswordChange();

  const confirmation = screen.getByLabelText("Confirm new password");
  expect(screen.getByText("New passwords do not match.")).toBeVisible();
  expect(confirmation).toHaveAttribute("aria-invalid", "true");
  expect(confirmation).toHaveAccessibleDescription("New passwords do not match.");
  expect(requests).toEqual([]);
});

it("changes a matching password and signs out as before", async () => {
  await renderSecurity();
  enterCurrentPassword();
  fireEvent.change(screen.getByLabelText("New password"), {
    target: { value: "next-password" },
  });
  fireEvent.change(screen.getByLabelText("Confirm new password"), {
    target: { value: "next-password" },
  });

  submitPasswordChange();

  await waitFor(() => expect(screen.getByText("sign-in route")).toBeVisible());
  expect(requests).toEqual(["change-password", "sign-out"]);
});

it("clears a stale password error when the user edits the form", async () => {
  server.use(
    http.post("*/api/auth/change-password", () => {
      requests.push("change-password");
      return HttpResponse.json({ message: "Current password is incorrect." }, { status: 403 });
    }),
  );
  await renderSecurity();
  enterCurrentPassword();
  fireEvent.change(screen.getByLabelText("New password"), {
    target: { value: "next-password" },
  });
  fireEvent.change(screen.getByLabelText("Confirm new password"), {
    target: { value: "next-password" },
  });
  submitPasswordChange();
  await waitFor(() => expect(screen.getByText("Current password is incorrect.")).toBeVisible());
  expect(screen.getAllByRole("alert")).toHaveLength(1);

  fireEvent.change(screen.getByLabelText("New password"), { target: { value: "" } });

  expect(screen.queryByText("Current password is incorrect.")).toBeNull();
  expect(screen.queryAllByRole("alert")).toHaveLength(0);
});

it("offers copy and download controls for backup codes", async () => {
  await renderSecurity();
  await startEnrollment();

  expect(screen.getByRole("button", { name: "Copy backup codes" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Download backup codes" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Copy backup codes" }));

  await waitFor(() => expect(screen.getByText("Backup codes copied.")).toBeVisible());
  fireEvent.click(screen.getByRole("button", { name: "Download backup codes" }));
  expect(screen.getByText(/backup-one/)).toBeVisible();
});

it("signs out after successful authenticator verification", async () => {
  await renderSecurity();
  await startEnrollment();
  fireEvent.change(screen.getByLabelText("Authenticator code"), { target: { value: "123456" } });

  fireEvent.click(screen.getByRole("button", { name: "I saved my codes — verify" }));

  await waitFor(() => expect(screen.getByText("sign-in route")).toBeVisible());
  expect(requests).toEqual(["enable", "verify", "sign-out"]);
});

it("still signs out after successfully disabling active two-factor authentication", async () => {
  twoFactorEnabled = true;
  await renderSecurity();
  enterCurrentPassword();
  fireEvent.click(screen.getByRole("button", { name: "Disable two-factor" }));
  const actions = await screen.findAllByRole("button", { name: "Disable two-factor" });

  fireEvent.click(actions.at(-1)!);

  await waitFor(() => expect(screen.getByText("sign-in route")).toBeVisible());
  expect(requests).toEqual(["disable", "sign-out"]);
});
