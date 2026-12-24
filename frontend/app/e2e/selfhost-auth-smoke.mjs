import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { chromium, expect } from "@playwright/test";

async function mailLink(email, subject, after) {
  for (let attempt = 0; attempt < 60; attempt++) {
    const messages = await (await fetch("http://localhost:8025/api/v1/messages")).json();
    const message = messages.messages?.find(
      (entry) =>
        entry.Subject === subject &&
        entry.To?.some((recipient) => recipient.Address === email) &&
        !after.has(entry.ID),
    );
    if (message) {
      const content = await (
        await fetch(`http://localhost:8025/api/v1/message/${message.ID}`)
      ).json();
      const link = content.Text.match(/https?:\/\/[^\s<>"']+\/api\/auth\/[^\s<>"']+/)?.[0];
      if (link) return link;
    }
    await delay(500);
  }
  throw new Error("Expected authentication email did not reach SMTP capture");
}

function totp(uri) {
  const secret = new URL(uri).searchParams.get("secret");
  if (!secret) throw new Error("Missing authenticator secret");
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const character of secret.toUpperCase().replace(/=+$/, ""))
    bits += alphabet.indexOf(character).toString(2).padStart(5, "0");
  const key = Buffer.from(bits.match(/.{8}/g)?.map((byte) => Number.parseInt(byte, 2)) ?? []);
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const digest = createHmac("sha1", key).update(counter).digest();
  return String(
    (digest.readUInt32BE(digest[digest.length - 1] & 15) & 0x7fffffff) % 1_000_000,
  ).padStart(6, "0");
}

async function exerciseApiKeys(page, origin, password) {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin });
  for (const [width, dark] of [
    [1280, false],
    [390, true],
  ]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`${origin}/settings?section=security`);
    const region = page.getByRole("region", { name: "API keys", exact: true });
    const start = region.getByRole("button", { name: "Create API key" });
    await start.focus();
    await page.evaluate((mode) => document.documentElement.classList.toggle("dark", mode), dark);
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Create API key" });
    const label = "Smoke " + width + " " + randomUUID().slice(0, 8);
    await dialog.getByLabel("Name", { exact: true }).fill(label);
    await expect(dialog.getByRole("checkbox", { name: "Read content" })).toBeChecked();
    const edit = dialog.getByRole("checkbox", { name: "Edit content" });
    await expect(edit).not.toBeChecked();
    await edit.focus();
    await page.keyboard.press("Space");
    await expect(edit).toBeChecked();
    await dialog.getByLabel("Current password", { exact: true }).fill(password);
    await page.keyboard.press("Enter");
    await dialog.getByRole("button", { name: "Copy", exact: true }).click();
    await expect(dialog.getByRole("status")).toHaveText("Key copied.");
    const copiedToken = await dialog.evaluate(async (el) => {
      const value = await navigator.clipboard.readText();
      await navigator.clipboard.writeText("");
      if (
        !value.startsWith("mlt_key_") ||
        el.querySelector("code")?.textContent !== value ||
        el.scrollWidth > el.clientWidth
      ) {
        return null;
      }
      return value;
    });
    assert.ok(
      copiedToken,
      "Copied API key must match displayed secret without horizontal overflow",
    );
    if (dark) {
      await page.goto(`${origin}/settings?section=account`);
      await page.goBack();
    } else {
      await page.keyboard.press("Escape");
    }
    const row = region.getByRole("article").filter({ hasText: label });
    await expect(row).toBeVisible();
    if (!dark) await expect(start).toBeFocused();
    await expect(page.getByText(/^mlt_key_/)).toHaveCount(0);
    const bearerHeaders = { Authorization: `Bearer ${copiedToken}` };
    const meWithKey = await page.context().request.get(`${origin}/api/v1/users/me`, {
      headers: bearerHeaders,
    });
    assert.equal(meWithKey.status(), 200, "Browser-issued API key must authenticate GET /users/me");
    const postsWithKey = await page.context().request.get(`${origin}/api/v1/posts`, {
      headers: bearerHeaders,
    });
    assert.equal(
      postsWithKey.status(),
      200,
      "Browser-issued API key must allow granted GET /posts",
    );
    const manageKeysWithKey = await page.context().request.get(`${origin}/api/v1/api-keys`, {
      headers: bearerHeaders,
    });
    assert.equal(
      manageKeysWithKey.status(),
      403,
      "Browser-issued API key must be denied on session-only /api/v1/api-keys",
    );
    const outOfScopeCreate = await page.context().request.post(`${origin}/api/v1/brand-profiles`, {
      data: { color: "#1d4ed8", name: "Denied API Key Profile" },
      headers: {
        ...bearerHeaders,
        "Idempotency-Key": `smoke-denied-${randomUUID()}`,
      },
    });
    assert.equal(
      outOfScopeCreate.status(),
      403,
      "Browser-issued API key without brand-profile:manage must be denied on POST /brand-profiles",
    );
    await row.getByRole("button", { name: "Revoke key" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Revoke key" }).click();
    await expect(row).toContainText("Revoked");
    await expect(start).toBeFocused();
    const afterUiRevoke = await page.context().request.get(`${origin}/api/v1/posts`, {
      headers: bearerHeaders,
    });
    assert.equal(
      afterUiRevoke.status(),
      401,
      "Browser-issued API key must be rejected immediately after UI revocation",
    );
  }
  await page.setViewportSize({ width: 1280, height: 900 });
}

export async function ownerBrowserSession({ origin, email, password, setupSecret, workspaceName }) {
  const browser = await chromium.launch({ headless: true });
  let context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    reducedMotion: "reduce",
  });
  let page = await context.newPage();
  await mkdir("artifacts/selfhost", { recursive: true });
  let phase = "initial setup";
  const signIn = async (currentPassword) => {
    await page.goto(`${origin}/sign-in`);
    await page.getByLabel("Email address", { exact: true }).fill(email);
    await page.getByLabel("Password", { exact: true }).fill(currentPassword);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
  };
  const captureOptionalSurface = async (name, heading) => {
    const rejectOptional = page.getByRole("button", { name: "Reject optional", exact: true });
    if (await rejectOptional.count()) await rejectOptional.click();
    for (const palette of ["light", "dark"]) {
      for (const viewport of [
        { height: 900, label: "desktop", width: 1280 },
        { height: 844, label: "phone", width: 390 },
      ]) {
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        await page.evaluate((mode) => {
          document.documentElement.classList.toggle("dark", mode === "dark");
        }, palette);
        await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          true,
          `${name} must not scroll horizontally at ${viewport.label} width`,
        );
        await page.screenshot({
          fullPage: true,
          path: `artifacts/selfhost/owner-${name}-${viewport.label}-${palette}.png`,
        });
      }
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.evaluate(() => document.documentElement.classList.remove("dark"));
  };
  const signOut = async () => {
    await page.getByRole("button", { name: "Account menu", exact: true }).click();
    await page
      .getByRole("menu", { name: "Account menu", exact: true })
      .getByRole("menuitem", { name: "Sign out", exact: true })
      .click();
    await page.waitForURL(/\/sign-in/);
  };
  try {
    await page.goto(`${origin}/sign-in`);
    await expect(page.getByRole("heading", { name: "Make this workspace yours." })).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
    );
    await page.setViewportSize({ width: 1280, height: 900 });
    const rejected = await context.request.post(`${origin}/api/auth/sign-up/email`, {
      data: { email, password, name: "Owner" },
    });
    assert.equal(rejected.status(), 403);
    await page.getByLabel("Your name", { exact: true }).fill("Installation owner");
    await page.getByLabel("Email address", { exact: true }).fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByLabel("Workspace name", { exact: true }).fill(workspaceName);
    phase = "live workspace preview behind the production security headers";
    await expect(
      page.frameLocator('iframe[name="medias-stage"]').locator('[data-stage-spot="workspace"]'),
    ).toHaveText(workspaceName, { timeout: 30_000 });
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByLabel("Setup secret", { exact: true }).fill(setupSecret);
    await page.getByRole("button", { name: "Create owner account", exact: true }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Owner account created" }),
    ).toBeVisible();
    phase = "email verification across a browser restart";
    const link = await mailLink(email, "Verify your Medias email", new Set());
    await page.goto(link);
    await context.close();
    const restartedContext = await browser.newContext({
      reducedMotion: "reduce",
      viewport: { width: 1280, height: 900 },
    });
    const restartedPage = await restartedContext.newPage();
    await restartedPage.goto(`${origin}/sign-in`);
    await restartedPage.getByLabel("Email address", { exact: true }).fill(email);
    await restartedPage.getByLabel("Password", { exact: true }).fill(password);
    await restartedPage.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(
      restartedPage.getByRole("heading", { name: "Help improve Medias", exact: true }),
    ).toBeVisible({ timeout: 30_000 });
    context = restartedContext;
    page = restartedPage;
    phase = "resumed first-run improvement screen";
    await expect(page.getByRole("switch", { name: "Usage statistics" })).not.toBeChecked();
    await expect(page.getByRole("switch", { name: "Diagnostic reports" })).not.toBeChecked();
    await captureOptionalSurface("improvement", "Help improve Medias");
    await page.getByRole("button", { name: "Skip", exact: true }).click();
    phase = "final first-run screen";
    await expect(page.getByRole("heading", { name: "You're ready", exact: true })).toBeFocused();
    await expect(
      page.getByRole("button", { name: "Enter the Workspace", exact: true }),
    ).toBeEnabled();
    await captureOptionalSurface("ready", "You're ready");
    await page.reload();
    await expect(page.getByRole("heading", { name: "You're ready", exact: true })).toBeVisible({
      timeout: 30_000,
    });
    await page.getByRole("button", { name: "Enter the Workspace", exact: true }).click();
    await page.waitForURL(/\/posts/);
    await expect(page.getByRole("heading", { name: "Posts", exact: true })).toBeVisible();
    phase = "closed registration after setup";
    const closed = await context.request.post(`${origin}/api/auth/sign-up/email`, {
      headers: { "X-Setup-Secret": setupSecret },
      data: { email: `other-${randomUUID()}@example.com`, password, name: "Another owner" },
    });
    assert.equal(closed.status(), 403);
    await signOut();
    await page.goto(`${origin}/sign-up`);
    await expect(page.getByRole("heading", { name: "Welcome back." })).toBeVisible();
    await expect(page.getByLabel("Setup secret", { exact: true })).toHaveCount(0);
    await signIn(password);
    await page.waitForURL(/\/posts/);
    phase = "account workspace name";
    await page.goto(`${origin}/settings?section=account`);
    const workspaceField = page
      .locator("dl > div")
      .filter({ has: page.locator("dt", { hasText: "Workspace" }) });
    await expect(workspaceField.locator("dd")).toHaveText(workspaceName);
    phase = "reporting settings";
    await page.goto(`${origin}/settings?section=privacy`);
    await expect(
      page.getByRole("heading", { name: "Improvement reporting", exact: true }),
    ).toBeVisible();
    await expect(page.getByText("Not requested").first()).toBeVisible();
    await expect(page.getByRole("switch", { name: "Usage statistics" })).not.toBeChecked();
    await captureOptionalSurface("settings-privacy", "Improvement reporting");
    phase = "scoped API keys";
    await exerciseApiKeys(page, origin, password);
    phase = "password change";
    await page.goto(`${origin}/settings?section=security`);
    let security = page.getByRole("region", { name: "Account security" });
    await security.getByLabel("Current password", { exact: true }).fill(password);
    const changedPassword = randomUUID() + randomUUID();
    await security.getByLabel("New password", { exact: true }).fill(changedPassword);
    await security.getByLabel("Confirm new password", { exact: true }).fill(changedPassword);
    await security
      .getByRole("button", { name: "Change password and sign out", exact: true })
      .click();
    await page.waitForURL(/\/sign-in/);
    await signIn(changedPassword);
    await page.waitForURL(/\/posts/);
    await signOut();
    phase = "password reset";
    await page.getByRole("button", { name: "Forgot password?", exact: true }).click();
    await page.getByLabel("Email address", { exact: true }).fill(email);
    await page.getByRole("button", { name: "Send reset link", exact: true }).click();
    phase = "password reset request acknowledgement";
    await expect(
      page.getByRole("status").filter({ hasText: "If this address belongs" }),
    ).toBeVisible();
    phase = "password reset SMTP delivery";
    const resetLink = await mailLink(email, "Reset your Medias password", new Set());
    const callback = await context.request.get(resetLink, { maxRedirects: 0 });
    assert.equal(
      callback.status(),
      302,
      "Recovery callback must return its redirect to the browser",
    );
    const destination = new URL(callback.headers().location);
    assert.equal(destination.pathname, "/sign-in");
    assert.equal(destination.searchParams.has("token"), true);
    const resetResponse = await page.goto(resetLink);
    phase = "password reset form";
    assert.equal(resetResponse?.status(), 200, "Recovery callback must reach the application");
    await expect(page.getByRole("heading", { name: "Choose a new password." })).toBeVisible();
    const recoveredPassword = randomUUID() + randomUUID();
    await page.getByLabel("Password", { exact: true }).fill(recoveredPassword);
    await page.getByRole("button", { name: "Update password", exact: true }).click();
    phase = "password reset completion";
    await expect(page.getByRole("status").filter({ hasText: "Password updated" })).toBeVisible();
    phase = "sign-in after password reset";
    await signIn(recoveredPassword);
    await page.waitForURL(/\/posts/);
    phase = "authenticator enrollment";
    await page.goto(`${origin}/settings?section=security`);
    security = page.getByRole("region", { name: "Account security" });
    await security.getByLabel("Current password", { exact: true }).fill(recoveredPassword);
    await security.getByRole("button", { name: "Set up authenticator", exact: true }).click();
    const setupKey = await security
      .getByLabel("Authenticator setup key", { exact: true })
      .inputValue();
    const backupCodes = (await security.locator("pre").textContent()).trim().split("\n");
    await security
      .getByLabel("Authenticator code", { exact: true })
      .fill(totp(`otpauth://totp/Medias?secret=${setupKey}`));
    await security.getByRole("button", { name: "I saved my codes — verify", exact: true }).click();
    await page.waitForURL(/\/sign-in/);
    phase = "backup recovery";
    await signIn(recoveredPassword);
    await expect(page.getByRole("heading", { name: "One more security check." })).toBeVisible();
    await expect(page.getByRole("heading", { name: "One more security check." })).toBeFocused();
    await page.getByLabel("Authenticator code", { exact: true }).fill("invalid-code");
    await page.getByRole("button", { name: "Verify and sign in", exact: true }).click();
    await expect(page.getByRole("alert")).toBeVisible();
    await page.getByRole("button", { name: "Use a backup code", exact: true }).click();
    await page.getByLabel("Backup code", { exact: true }).fill(backupCodes[0]);
    await page.getByRole("button", { name: "Verify and sign in", exact: true }).click();
    await page.waitForURL(/\/posts/);
    phase = "authenticator removal";
    await page.goto(`${origin}/settings?section=security`);
    security = page.getByRole("region", { name: "Account security" });
    await security.getByLabel("Current password", { exact: true }).fill(recoveredPassword);
    await security.getByRole("button", { name: "Disable two-factor", exact: true }).click();
    await page
      .getByRole("alertdialog", { name: "Disable two-factor", exact: true })
      .getByRole("button", { name: "Disable two-factor", exact: true })
      .click();
    await page.waitForURL(/\/sign-in/);
    await signIn(recoveredPassword);
    await page.waitForURL(/\/posts/);
    return (await context.cookies()).map((cookie) => `${cookie.name}=${cookie.value}`).join("; ");
  } catch {
    const current = new URL(page.url());
    console.error("Owner browser state", {
      phase,
      onSignIn: current.pathname === "/sign-in",
      resetTokenInLocation: current.searchParams.has("token"),
      invalidLink: current.searchParams.has("error"),
      resetForm: await page.getByRole("heading", { name: "Choose a new password." }).count(),
      signInForm: await page.getByRole("heading", { name: "Welcome back." }).count(),
    });
    throw new Error(
      `Owner browser smoke failed during ${phase}; sensitive browser details suppressed.`,
    );
  } finally {
    await browser.close();
  }
}
