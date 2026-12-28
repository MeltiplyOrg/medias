// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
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
