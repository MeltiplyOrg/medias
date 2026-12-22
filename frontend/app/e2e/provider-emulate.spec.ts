import { randomUUID } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";

import {
  openOwnerWorkspace,
  ownerCredentials,
  selectPostView,
  waitForWorkspace,
} from "./workspace-session";

test.use({ screenshot: "only-on-failure", trace: "retain-on-failure" });

const DEFAULT_TEST_ADMIN_URL =
  "postgres://postgres:medias-admin-local@127.0.0.1:5433/medias?sslmode=disable";

async function resetEmulatedAccounts(): Promise<void> {
  const connectionString =
    process.env.MEDIAS_DATABASE_TEST_ADMIN_URL?.trim() || DEFAULT_TEST_ADMIN_URL;
  const url = new URL(connectionString);
  if (!["127.0.0.1", "localhost"].includes(url.hostname) || url.pathname !== "/medias") {
    throw new Error("Emulated channel reset requires the dedicated loopback test database");
  }
  const pool = new Pool({ connectionString });
  try {
    await pool.query(
      `DELETE FROM platform_accounts
       WHERE username IN ('tiktokapitestuser', 'threadsapitestuser', 'emulatedev')
          OR display_name IN ('TikTok API Test User', 'Threads API Test User', 'Emulate Dev Channel')`,
    );
  } finally {
    await pool.end();
  }
}

async function createIsolatedBrandProfile(page: Page): Promise<string> {
  const credentials = ownerCredentials();
  await openOwnerWorkspace(page, credentials);
  await waitForWorkspace(page);
  await page.goto("/channels?tab=profiles");
  await expect(page.getByRole("heading", { name: "Channels", exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await page.getByRole("button", { name: "Create Brand Profile", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Create Brand Profile", exact: true });
  const profileName = `${credentials.name} profile ${randomUUID().slice(0, 6)}`;
  await editor.getByLabel("Profile name", { exact: true }).fill(profileName);
  await editor.getByRole("button", { name: "Create profile", exact: true }).click();
  await expect(editor).not.toBeVisible({ timeout: 30_000 });
  return profileName;
}

async function connectEmulatedChannel(
  page: Page,
  platformName: string,
  profileName: string,
  expectedHandle: RegExp,
): Promise<void> {
  await page.goto("/channels");
  await expect(page.getByRole("heading", { name: "Channels", exact: true })).toBeVisible({
    timeout: 30_000,
  });

  await page
    .getByRole("button", { name: "Add account", exact: true })
    .and(page.locator(":not([data-sidebar-item])"))
    .click();
  const dialog = page.getByRole("dialog", { name: "Connect social account", exact: true });
  await expect(dialog).toBeVisible({ timeout: 15_000 });

  const appOrigin = new URL(page.url()).origin;
  await dialog.getByPlaceholder("Search platforms…").fill(platformName);
  await dialog.getByRole("button", { name: "Connect", exact: true }).first().click();

  // Browser follows the loopback OAuth authorization redirect to the local emulator.
  await page.waitForURL(
    (url) =>
      url.origin !== appOrigin &&
      url.protocol === "http:" &&
      (url.hostname === "127.0.0.1" || url.hostname === "localhost"),
    { timeout: 30_000 },
  );
  const approveButton = page.locator('form.user-form button[type="submit"]').first();
  await expect(approveButton).toBeVisible({ timeout: 15_000 });
  await approveButton.click();

  // Emulator redirects back through Medias OAuth callback to channel assignment.
  await page.waitForURL(/\/channels\/connect\?/, { timeout: 30_000 });
  const profileOption = page.getByRole("radio", { name: profileName, exact: true });
  const profileLabel = page.locator("label", { has: profileOption });
  await expect(profileLabel).toBeVisible({ timeout: 30_000 });
  await profileLabel.click();
  await expect(profileOption).toBeChecked();

  const connectChannel = page.getByRole("button", { name: "Connect Channel", exact: true });
  await expect(connectChannel).toBeEnabled({ timeout: 15_000 });
  await connectChannel.click();

  await page.waitForURL(/\/channels(?:\?|$)/, { timeout: 30_000 });
  await expect(page.getByText(expectedHandle).first()).toBeVisible({ timeout: 30_000 });
}

async function selectOnlyThreadsDestination(page: Page, profileName: string): Promise<void> {
  const destinations = page.getByRole("region", { name: "Destinations", exact: true });
  await expect(destinations).toBeVisible({ timeout: 30_000 });

  const chooseProfiles = destinations.getByRole("button", {
    name: "Choose Brand Profiles",
    exact: true,
  });
  if (await chooseProfiles.isVisible()) {
    await chooseProfiles.click();
    const profileItem = page.getByRole("menuitemcheckbox", { name: profileName, exact: true });
    await profileItem.waitFor({ state: "visible", timeout: 15_000 });
    await profileItem.click();
    await page.keyboard.press("Escape");
  }

  const tiktokButton = destinations
    .getByRole("region", { name: "TikTok", exact: true })
    .getByRole("button");
  const threadsButton = destinations
    .getByRole("region", { name: "Threads", exact: true })
    .getByRole("button");
  const youtubeButton = destinations
    .getByRole("region", { name: "YouTube", exact: true })
    .getByRole("button");

  await expect(tiktokButton).toHaveAttribute("aria-pressed", "true", { timeout: 30_000 });
  await expect(threadsButton).toHaveAttribute("aria-pressed", "true", { timeout: 30_000 });
  await expect(youtubeButton).toHaveAttribute("aria-pressed", "true", { timeout: 30_000 });

  await tiktokButton.click();
  await youtubeButton.click();

  await expect(tiktokButton).toHaveAttribute("aria-pressed", "false");
  await expect(youtubeButton).toHaveAttribute("aria-pressed", "false");
  await expect(threadsButton).toHaveAttribute("aria-pressed", "true");
}

test.describe("browser OAuth and publishing against local social-media emulators", () => {
  test("connects TikTok, Threads, and YouTube via emulator consent and publishes a post", async ({
    page,
  }) => {
    await resetEmulatedAccounts();
    const profileName = await createIsolatedBrandProfile(page);

    await connectEmulatedChannel(page, "TikTok", profileName, /tiktokapitestuser/i);
    await connectEmulatedChannel(page, "Threads", profileName, /threadsapitestuser/i);
    await connectEmulatedChannel(page, "YouTube", profileName, /emulatedev|Emulate Dev Channel/i);

    await page.goto("/posts");
    await waitForWorkspace(page);

    await page.getByRole("button", { name: "Create post", exact: true }).click();
    const composer = page.getByRole("dialog", { name: "New Post", exact: true });
    await expect(composer).toBeVisible({ timeout: 30_000 });

    const caption = `Browser emulate publish ${randomUUID().slice(0, 8)}`;
    await page.getByPlaceholder(/what do you want to publish/i).fill(caption);
    await selectOnlyThreadsDestination(page, profileName);

    await composer
      .getByRole("radiogroup", { name: "Publishing", exact: true })
      .getByRole("radio", { name: "Now", exact: true })
      .click();
    await composer.getByRole("button", { name: "Publish Now", exact: true }).click();
    await composer.waitFor({ state: "hidden", timeout: 60_000 });
    await waitForWorkspace(page);

    await selectPostView(page, "Table");
    const postRow = page.getByRole("row").filter({ hasText: caption }).first();
    await expect(postRow).toBeVisible({ timeout: 30_000 });
    await expect(postRow).toContainText(/published/i, { timeout: 60_000 });
  });
});
