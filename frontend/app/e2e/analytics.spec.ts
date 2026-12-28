import { expect, test } from "@playwright/test";

import { seedAnalyticsCohort } from "./analytics-fixtures";
import {
  activeBrandProfileName,
  closeFilters,
  controlledProviderAccountId,
  openFilters,
  provisionControlledChannels,
} from "./publication-fixtures";
import { openIsolatedOwnerWorkspace } from "./workspace-session";

test("keeps analytics honest across scope, range, platform, and ranking changes", async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  const workspace = await openIsolatedOwnerWorkspace(page);
  await provisionControlledChannels(request, workspace.profileName, [
    {
      platform: "instagram",
      displayName: "Analytics Instagram",
      providerUserId: controlledProviderAccountId("instagram"),
    },
    {
      platform: "threads",
      displayName: "Analytics Threads",
      providerUserId: controlledProviderAccountId("threads"),
    },
  ]);
  await seedAnalyticsCohort(workspace.profileName);

  const analyticsChunk = await page.evaluate(async () => {
    const scripts = performance
      .getEntriesByType("resource")
      .map((entry) => entry.name)
      .filter((url) => url.endsWith(".js"));
    for (const url of scripts) {
      const text = await fetch(url).then((response) => response.text());
      if (text.includes("recharts")) return url;
    }
    return null;
  });
  expect(analyticsChunk, "Posts must not download the Analytics chart chunk").toBeNull();

  const sidebar = page.locator("aside nav");
  await sidebar.getByRole("link", { name: "Analytics", exact: true }).click();
  await expect(page).toHaveURL(/\/analytics(?:\?|$)/);
  await expect(page.getByRole("heading", { name: "Analytics", exact: true })).toBeVisible();
  await activeBrandProfileName(page, workspace.profileName);

  await expect(page.getByLabel("Views: 4,080")).toBeVisible();
  await expect(page.getByLabel("Published destinations: 14")).toBeVisible();
  await page.getByRole("button", { name: "About these numbers" }).hover();
  await expect(page.getByRole("tooltip")).toContainText("Metrics are cumulative snapshots");
  await expect(page.getByRole("tooltip")).toContainText("Last synced");

  const openTab = (name: "Overview" | "Breakdown" | "Posts") =>
    page.getByRole("tab", { name, exact: true }).click();
  await openTab("Breakdown");
  const chartTable = page.locator("div.sr-only table").filter({ hasText: "Total engagement" });
  await expect(chartTable).toContainText("Instagram");
  await expect(chartTable).toContainText("3,820");
  await expect(chartTable).toContainText("Threads");
  await expect(chartTable.getByRole("row", { name: /TikTok/ })).toContainText("60");

  await openTab("Posts");
  const posts = page.getByRole("tabpanel", { name: "Posts", exact: true });
  const ranked = posts.locator("tbody tr").filter({ hasText: "Analytics E2E" });
  await expect(ranked.first()).toContainText("Analytics E2E older");
  await ranked.first().getByRole("button", { name: "Analytics E2E older" }).click();
  const detail = page.getByRole("dialog");
  await expect(detail.getByRole("button", { name: "Open Post" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(detail).toBeHidden();

  const pager = posts.getByRole("navigation", { name: "Top posts" });
  const seen: string[] = [];
  for (let turn = 1, more = true; more; turn += 1) {
    await expect(pager).toContainText(`Page ${turn}`);
    await expect(posts.locator('[aria-busy="true"]')).toHaveCount(0);
    seen.push(...(await ranked.allInnerTexts()));
    await pager.scrollIntoViewIfNeeded();
    const next = page.getByRole("button", { name: "Next page", exact: true });
    more = await next.isEnabled();
    if (more) await next.click();
  }
  expect(seen).toHaveLength(12);
  expect(seen.find((row) => row.includes("Analytics E2E TikTok only"))).toContain("50");
  expect(seen.filter((row) => row.includes("Not supported"))).toHaveLength(0);
  expect(seen.filter((row) => row.includes("Awaiting sync"))).toHaveLength(1);

  const sortBy = (metric: string) =>
    posts.getByRole("button", { name: `Sort by ${metric}`, exact: true }).click();
  await sortBy("Shares");
  await expect(page).toHaveURL(/metric=shares/);
  await expect(ranked.first()).toContainText("Analytics E2E launch");

  await openTab("Overview");
  const range = page.getByRole("radiogroup", { name: "Range", exact: true });
  await range.getByRole("radio", { name: "Last 7 days" }).click();
  await expect(page).toHaveURL(/range=7d/);
  await expect(page.getByLabel("Views: 3,180")).toBeVisible();
  await page.goBack();
  await expect(page.getByLabel("Views: 4,080")).toBeVisible();
  await expect(page).toHaveURL(/range=30d/);

  await openTab("Breakdown");
  const comparison = page.getByRole("heading", { name: "Engagement by platform" });
  await expect(comparison).toBeVisible();
  const filters = await openFilters(page);
  await filters.getByRole("combobox", { name: "Platform", exact: true }).click();
  await page.getByRole("option", { name: "Threads" }).click();
  await closeFilters(page);
  await expect(page).toHaveURL(/platform=threads/);
  await expect(comparison).toBeHidden();
  await openTab("Overview");
  await expect(page.getByLabel("Views: 200")).toBeVisible();
  await expect(page.getByLabel("Published destinations: 1")).toBeVisible();
  await openTab("Posts");
  await expect(ranked).toHaveCount(1);
  await page.goBack();
  await openTab("Overview");
  await expect(page.getByLabel("Views: 4,080")).toBeVisible();

  await openTab("Posts");
  await sortBy("Views");
  await expect(page).toHaveURL(/metric=views/);

  await page.evaluate(() => {
    localStorage.setItem("medias.theme", "light");
    document.cookie = "medias-theme=light; Path=/; Max-Age=31536000; SameSite=Lax";
  });
  await page.reload();
  await activeBrandProfileName(page, workspace.profileName);
  await expect(page.getByRole("heading", { name: "Analytics", exact: true })).toBeVisible();
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  await page.screenshot({
    animations: "disabled",
    path: testInfo.outputPath("analytics-light.png"),
  });
  await page.evaluate(() => {
    localStorage.setItem("medias.theme", "dark");
    document.cookie = "medias-theme=dark; Path=/; Max-Age=31536000; SameSite=Lax";
  });
  await page.reload();
  await activeBrandProfileName(page);
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.screenshot({
    animations: "disabled",
    path: testInfo.outputPath("analytics-dark.png"),
  });

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await activeBrandProfileName(page);
  await openTab("Overview");
  await expect(page.getByRole("heading", { name: "Best time to post" })).toBeVisible();
  await expect(page.getByLabel("Views: 4,080")).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await activeBrandProfileName(page);
  await expect(page.getByRole("heading", { name: "Top posts" })).toBeVisible();
  await expect(page.getByText("Analytics E2E older").last()).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);

  const heatmap = page.getByRole("group", { name: "Best time to post", exact: true });
  await expect(heatmap).toBeVisible();
  await expect
    .poll(() => heatmap.evaluate((element) => element.scrollWidth <= element.clientWidth + 1))
    .toBe(true);
  await page.screenshot({
    animations: "disabled",
    path: testInfo.outputPath("analytics-phone.png"),
  });

  await page.setViewportSize({ width: 320, height: 568 });
  await expect
    .poll(() => heatmap.evaluate((element) => element.scrollWidth <= element.clientWidth + 1))
    .toBe(true);
  const narrowOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(narrowOverflow).toBeLessThanOrEqual(1);
  await page.screenshot({
    animations: "disabled",
    path: testInfo.outputPath("analytics-phone-320.png"),
  });
});
