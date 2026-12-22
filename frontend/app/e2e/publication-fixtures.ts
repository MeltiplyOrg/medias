import { Buffer } from "node:buffer";
import { createHash, randomUUID } from "node:crypto";

import type { APIRequestContext, Locator, Page, Response } from "@playwright/test";

import { expect } from "@playwright/test";
import { Schema } from "effect";

export interface ControlledPublication {
  accountId: string;
  caption: string;
  hashtags: string[];
  media: readonly {
    checksum: string;
    contentType: string;
    fileSize: number;
    key: string;
  }[];
  operationId: string;
  platform: string;
  publicationId: string;
  publishedAt: string;
  providerOptions?: unknown;
  state: "cancelled" | "published";
}

export type ControlledPlatform = "facebook" | "instagram" | "threads" | "tiktok" | "youtube";

export interface ControlledChannelSpec {
  displayName: string;
  platform: ControlledPlatform;
  providerUserId: string;
}

const provisionedChannelsSchema = Schema.Struct({
  brand_profile_id: Schema.String,
  channels: Schema.Array(
    Schema.Struct({
      display_name: Schema.String,
      id: Schema.String,
      platform: Schema.String,
      platform_user_id: Schema.String,
    }),
  ),
  organization_id: Schema.String,
});

export type ProvisionedChannelsResult = typeof provisionedChannelsSchema.Type;

export interface ControlledMediaBytes {
  bytes: Buffer;
  computedChecksum: string;
  contentType: string;
  recordedChecksum: string;
}

const controlledProviderRoutePrefix = "/controlled-provider/v1";

function controlledProviderOrigin(): string {
  return process.env.MEDIAS_E2E_API_BASE_URL?.trim() || "http://127.0.0.1:8787";
}

function fixtureUrl(path: string): string {
  return `${controlledProviderOrigin()}${controlledProviderRoutePrefix}${path}`;
}

function acceptanceApiUrl(path: string): string {
  return `${controlledProviderOrigin()}${path}`;
}

export function controlledProviderAccountId(platform: ControlledPlatform): string {
  return `controlled-${platform}-${randomUUID().replaceAll("-", "").slice(0, 12)}`;
}

const fixtureBrandProfileNames = new WeakMap<Page, string>();

function filtersPanel(page: Page): Locator {
  return page.getByRole("dialog", { name: /^Filter/ });
}

export async function openFilters(page: Page): Promise<Locator> {
  const panel = filtersPanel(page);
  if (!(await panel.isVisible())) await page.getByRole("button", { name: /^Filter/ }).click();
  await expect(panel).toBeVisible();
  return panel;
}

export async function closeFilters(page: Page): Promise<void> {
  await page.keyboard.press("Escape");
  await expect(filtersPanel(page)).toBeHidden();
}

export async function selectBreadcrumbProfile(page: Page, profileName: string) {
  await page
    .getByRole("navigation", { name: "Breadcrumb", exact: true })
    .locator('button[aria-haspopup="menu"]')
    .last()
    .click();
  await page.getByRole("menuitemradio").filter({ hasText: profileName }).click();
}

export async function activeBrandProfileName(page: Page, profileName?: string): Promise<string> {
  const name = profileName ?? fixtureBrandProfileNames.get(page);
  if (!name) throw new Error("A new browser page must select its named fixture Brand Profile.");
  const panel = await openFilters(page);
  const trigger = panel
    .getByRole("group", { name: "Brand Profile", exact: true })
    .locator('button[aria-haspopup="menu"], [role="combobox"]');
  await expect(trigger).toBeVisible({ timeout: 30_000 });
  const popupRole = await trigger.getAttribute("aria-haspopup");
  await trigger.click();
  if (popupRole === "menu") {
    const menu = page.getByRole("menu", { name: "Brand Profile", exact: true });
    const option = menu.getByRole("menuitemcheckbox", { name, exact: true });
    await expect(option).toBeVisible({ timeout: 30_000 });
    if ((await option.getAttribute("aria-checked")) !== "true") {
      await option.click();
    }
    for (const item of await menu.getByRole("menuitemcheckbox").all()) {
      const itemLabel = (await item.textContent())?.trim();
      if (
        itemLabel &&
        itemLabel !== name &&
        itemLabel !== "All Brand Profiles" &&
        (await item.getAttribute("aria-checked")) === "true"
      ) {
        await item.click();
      }
    }
    await expect(option).toBeChecked();
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
  } else {
    await page.getByRole("option", { name, exact: true }).click();
  }
  fixtureBrandProfileNames.set(page, name);
  await closeFilters(page);
  return name;
}

export async function showChannel(page: Page, name: string): Promise<void> {
  const providers = page.getByRole("tablist", { name: "Channels", exact: true }).getByRole("tab");
  await expect(providers.nth(1)).toBeVisible();
  const region = page.getByRole("region", { name, exact: true });
  for (const provider of (await providers.all()).slice(1)) {
    await provider.click();
    const account = page.getByRole("tab", { name: new RegExp(`^${name}`) });
    if (await account.isVisible()) await account.click();
    if (await region.isVisible()) return;
  }
  throw new Error(`No composer tab shows ${name}`);
}

export async function showSharedContent(page: Page): Promise<void> {
  await page.getByRole("tab", { name: "All channels", exact: true }).click();
}

export async function editPostFromRow(page: Page, row: Locator): Promise<void> {
  await row.getByTitle("View details").click();
  await page
    .getByRole("dialog", { name: "Post details", exact: true })
    .getByRole("button", { name: "Edit post", exact: true })
    .click();
}

export async function closeComposer(page: Page): Promise<void> {
  const composer = page.getByRole("dialog", { name: /^(?:new post|edit post)$/i });
  await composer.getByRole("button", { name: "Close", exact: true }).click();
  await expect(composer).toBeHidden();
}

export async function tickScheduledDispatcher(
  request: APIRequestContext,
  headers: Record<string, string>,
): Promise<void> {
  const tick = await request.post(acceptanceApiUrl("/__test__/automation/scheduled"), {
    headers,
    timeout: 120_000,
  });
  expect(tick.status(), await tick.text()).toBe(204);
}

export async function provisionControlledChannels(
  request: APIRequestContext,
  profileName: string,
  channels: readonly ControlledChannelSpec[],
): Promise<ProvisionedChannelsResult> {
  const response = await request.post(fixtureUrl("/channels"), {
    data: {
      channels: channels.map((channel) => ({
        display_name: channel.displayName,
        platform: channel.platform,
        provider_user_id: channel.providerUserId,
      })),
      profile_name: profileName,
    },
  });
  const failureDetail = response.status() === 201 ? "" : await response.text();
  expect(
    response.status(),
    `provisioning ${channels.length} controlled channel(s) for "${profileName}": ${failureDetail}`,
  ).toBe(201);
  return Schema.decodeUnknownSync(provisionedChannelsSchema)(await response.json());
}

export async function readControlledPublications(
  request: APIRequestContext,
  accountId: string,
): Promise<ControlledPublication[]> {
  const response = await request.get(
    fixtureUrl(`/publications?account_id=${encodeURIComponent(accountId)}`),
  );
  expect(response.status(), `reading controlled publications for ${accountId}`).toBe(200);
  const body = (await response.json()) as { publications: ControlledPublication[] };
  return body.publications;
}

export async function readLiveControlledCopies(
  request: APIRequestContext,
  accountId: string,
): Promise<ControlledPublication[]> {
  const publications = await readControlledPublications(request, accountId);
  return publications.filter((publication) => publication.state === "published");
}

export async function readControlledMedia(
  request: APIRequestContext,
  input: {
    accountId: string;
    index: number;
    publicationId: string;
  },
): Promise<ControlledMediaBytes> {
  const response = await request.get(
    fixtureUrl(
      `/publications/${encodeURIComponent(input.publicationId)}/media/${input.index}?account_id=${encodeURIComponent(input.accountId)}`,
    ),
  );
  expect(response.status(), `reading controlled media ${input.publicationId}#${input.index}`).toBe(
    200,
  );
  const bytes = await response.body();
  return {
    bytes,
    computedChecksum: createHash("sha256").update(bytes).digest("hex"),
    contentType: response.headers()["content-type"] ?? "",
    recordedChecksum: response.headers()["x-controlled-checksum"] ?? "",
  };
}

export async function scriptControlledFailures(
  request: APIRequestContext,
  accountId: string,
  failNextPublishes: number,
): Promise<void> {
  const response = await request.post(fixtureUrl("/scripts"), {
    data: { account_id: accountId, fail_next_publishes: failNextPublishes },
  });
  expect(
    response.status(),
    `scripting ${failNextPublishes} controlled failure(s) for ${accountId}`,
  ).toBe(200);
}

export async function configurePublishingQueue(
  page: Page,
  profileName: string,
  queueName: string,
  instants: readonly Date[],
): Promise<Response> {
  await page.goto("/queues");
  await selectBreadcrumbProfile(page, profileName);
  await page.getByRole("button", { name: "Create Queue", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Create Queue", exact: true });
  await editor.getByLabel("Queue name", { exact: true }).fill(queueName);
  await editor.getByRole("button", { name: /^Queue timezone:/ }).click();
  const timezoneSearch = editor.getByRole("textbox", { name: "Search timezones…", exact: true });
  await timezoneSearch.fill("reykjavik");
  await page.getByRole("option", { name: "Atlantic/Reykjavik", exact: true }).click();
  await expect(editor.getByRole("button", { name: /^Queue timezone:/ })).toHaveAttribute(
    "aria-label",
    "Queue timezone: Atlantic/Reykjavik",
  );
  await editor.getByRole("button", { name: /^Queue timezone:/ }).click();
  await timezoneSearch.fill("utc");
  await page.getByRole("option", { name: "UTC", exact: true }).click();
  await expect(editor.getByRole("button", { name: /^Queue timezone:/ })).toHaveAttribute(
    "aria-label",
    "Queue timezone: UTC",
  );
  await expect(timezoneSearch).toBeHidden();
  for (const [index, instant] of instants.entries()) {
    if (index > 0) await editor.getByRole("button", { name: "Add slot", exact: true }).click();
    const weekday = editor.getByRole("combobox", { name: `Weekday ${index + 1}`, exact: true });
    await weekday.click();
    const day = new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "UTC" }).format(
      instant,
    );
    const dayOption = page.getByRole("option", { name: day, exact: true });
    await dayOption.click();
    await expect(weekday).toHaveText(day);
    await expect(dayOption)
      .toBeHidden({ timeout: 500 })
      .catch(async () => {
        await page.keyboard.press("Escape");
        await expect(dayOption).toBeHidden();
      });
    const time = editor.getByRole("group", { name: `Slot time ${index + 1}`, exact: true });
    const hour = time.getByRole("spinbutton", { name: /hour/i });
    const minute = time.getByRole("spinbutton", { name: /minute/i });
    await hour.pressSequentially(instant.toISOString().slice(11, 13));
    await minute.pressSequentially(instant.toISOString().slice(14, 16));
    await expect(hour).toHaveValue(instant.toISOString().slice(11, 13));
    await expect(minute).toHaveValue(instant.toISOString().slice(14, 16));
  }
  const submitted = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/v1/queues") && response.request().method() === "POST",
  );
  await editor.getByRole("button", { name: "Save Queue", exact: true }).click();
  const response = await submitted;
  expect(response.status(), await response.text()).toBe(201);
  await expect(editor).toBeHidden();
  await expect(
    page
      .getByRole("region", { name: "Publishing Queues", exact: true })
      .getByRole("button", { name: queueName, exact: true }),
  ).toBeVisible();
  return response;
}
