import { expect, test, type Locator, type Page } from "@playwright/test";

import catalog from "../../public/src/lib/docs-catalog.json" with { type: "json" };

const publicUrl = process.env.MEDIAS_E2E_PUBLIC_URL?.trim();

async function allowFunctionalConsent(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const consent = encodeURIComponent(
      JSON.stringify({
        expires: Date.now() + 180 * 24 * 60 * 60 * 1_000,
        functional: true,
        v: 1,
      }),
    );
    document.cookie = `medias-consent=${consent}; Path=/; Max-Age=15552000; SameSite=Lax`;
  });
}

function publicPath(baseUrl: string, pathname: string): string {
  return new URL(`.${pathname}`, baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`).href;
}

async function openShowcase(page: Page): Promise<Locator> {
  const features = page.locator("#features");
  await features.scrollIntoViewIfNeeded();
  await expect(features.locator("astro-island")).not.toHaveAttribute("ssr");
  return features;
}

test.describe("public site verification", () => {
  test.skip(!publicUrl, "MEDIAS_E2E_PUBLIC_URL is required for the public-site journeys");

  test.beforeEach(async ({ page }) => {
    await allowFunctionalConsent(page);
  });

  test("keeps landing navigation, samples, and the phone header honest", async ({
    page,
  }, testInfo) => {
    test.setTimeout(90_000);
    const origin = publicUrl!;

    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(publicPath(origin, "/"));
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Ship together.");

    await page.keyboard.press("Tab");
    const skipLink = page.getByRole("link", { name: "Skip to content", exact: true });
    await expect(skipLink).toBeFocused();
    await skipLink.press("Enter");
    await expect(page.locator("#main")).toBeVisible();

    for (const section of ["product", "features", "workflow"]) {
      await page.locator(`a[href="#${section}"]`).first().click();
      await expect(page).toHaveURL(new RegExp(`#${section}$`));
      await expect(page.locator(`#${section}`)).toBeInViewport();
    }

    const features = await openShowcase(page);
    const channels = features.getByRole("radiogroup", { name: "Preview a channel caption" });
    await expect(channels.getByRole("radio", { name: "Instagram" })).toBeChecked();
    await channels.getByRole("radio", { name: "TikTok" }).click();
    await expect(features.getByText("Look up. Slow down.", { exact: true })).toBeVisible();
    await features.getByRole("button", { name: "Add to queue", exact: true }).click();
    await expect(features.getByRole("status").filter({ hasText: /^Assigned / })).toBeVisible();
    await features.getByRole("switch", { name: "content:write" }).click();
    await expect(
      features.getByRole("status").filter({ hasText: "insufficient_api_key_scope" }),
    ).toBeVisible();
    expect(await features.locator("form").count()).toBe(0);

    const signInLinks = page.getByRole("link", { name: /^(Log in|Get started)/ });
    expect(await signInLinks.count()).toBeGreaterThan(0);
    for (const href of await signInLinks.evaluateAll((links) =>
      links.map((link) => (link as HTMLAnchorElement).href),
    )) {
      const url = new URL(href);
      expect(url.origin).not.toBe(new URL(origin).origin);
      expect(url.pathname).toBe("/sign-in");
    }

    await expect(page.getByRole("button", { name: /Switch to .* theme/ })).toHaveCount(0);
    await expect(page.locator("html")).not.toHaveClass(/dark/);
    await expect(page.locator("html")).toHaveAttribute("data-palette", "light");
    await page.reload();
    await expect(page.locator("html")).not.toHaveClass(/dark/);
    await expect(page.locator("html")).toHaveAttribute("data-palette", "light");
    await page.screenshot({
      animations: "disabled",
      fullPage: true,
      path: testInfo.outputPath("public-landing-light-1440.png"),
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
      .toBe(true);
    const header = page.getByRole("banner");
    const docsLink = header
      .getByRole("navigation", { name: "Main navigation" })
      .getByRole("link", { name: "Docs", exact: true });
    await expect(docsLink).toBeInViewport();
    expect((await docsLink.boundingBox())!.height).toBeLessThanOrEqual(44);
    await expect(header.getByRole("link", { name: "Log in", exact: true })).toBeInViewport();
    await expect(header.getByRole("link", { name: /^Get started/ })).toBeInViewport();
    await page.screenshot({
      animations: "disabled",
      fullPage: true,
      path: testInfo.outputPath("public-landing-light-390.png"),
    });
  });

  test("navigates guides and the build-time search across themes", async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    const origin = publicUrl!;
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(publicPath(origin, "/"));
    await page
      .getByRole("navigation", { name: "Footer navigation" })
      .getByRole("link", {
        name: "Docs",
        exact: true,
      })
      .click();
    await expect(page).toHaveURL(/\/docs\/?$/);
    await expect(page.getByRole("heading", { level: 1, name: "Medias Docs" })).toBeVisible();

    const channelsLink = page.locator("a.docs-nav-item", { hasText: "Channels" }).first();
    await expect(channelsLink).toBeVisible();
    await channelsLink.click();
    await expect(page).toHaveURL(/\/docs\/channels\/?$/);
    await expect(page.getByRole("heading", { level: 1, name: "Channels" })).toBeVisible();
    await expect(channelsLink).toHaveAttribute("aria-current", "page");

    const searchTrigger = page.getByRole("button", { name: "Search documentation", exact: true });
    await searchTrigger.focus();
    await searchTrigger.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Search", exact: true });
    await expect(dialog).toBeVisible();
    const field = dialog.getByRole("combobox", { name: "Search", exact: true });
    await field.fill("cookie");
    await expect(dialog.getByRole("option").first()).toHaveText("Cookies and storage", {
      timeout: 30_000,
    });
    await field.press("Enter");
    await expect(page).toHaveURL(/\/docs\/cookies\/?$/);

    await searchTrigger.click();
    await field.fill("resource limits");
    const result = dialog.getByRole("option", { name: "Resource usage", exact: true });
    await expect(result).toBeVisible({ timeout: 30_000 });
    await result.click();
    await expect(page).toHaveURL(/\/docs\/resource-limits(?:\/|#|$)/);
    await expect(page.getByRole("heading", { level: 1, name: "Resource usage" })).toBeVisible();

    await searchTrigger.click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(searchTrigger).toBeFocused();

    const markdownHref = await page.locator(".docs-agent-metadata a").last().getAttribute("href");
    expect(markdownHref).toMatch(/\/docs\/resource-limits\.md$/);
    const markdown = await page.request.get(new URL(markdownHref!, origin).href);
    expect(markdown.status()).toBe(200);
    expect(await markdown.text()).toContain("# Resource usage");
    const index = await page.request.get(publicPath(origin, "/llms.txt"));
    expect(index.status()).toBe(200);
    await expect(index.text()).resolves.toContain("/docs/resource-limits.md");

    const toggle = page
      .locator(".docs-prefs")
      .getByRole("button", { name: /Switch to dark theme/ });
    await toggle.click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.screenshot({
      animations: "disabled",
      fullPage: true,
      path: testInfo.outputPath("public-docs-dark-1440.png"),
    });
    await page.getByRole("link", { name: "Medias home", exact: true }).first().click();
    await expect(page).toHaveURL(new RegExp(`${origin.replace(/\/$/, "")}/?$`));
    await expect(page.locator("html")).not.toHaveClass(/dark/);
    await expect(page.locator("html")).toHaveAttribute("data-palette", "light");
    await expect(page.getByRole("button", { name: /Switch to .* theme/ })).toHaveCount(0);

    await page.goto(publicPath(origin, "/docs/not-a-guide"));
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
    await page.getByRole("link", { name: "Back to docs", exact: true }).click();
    await expect(page).toHaveURL(/\/docs\/?$/);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(publicPath(origin, "/docs/channels"));
    await expect(page.getByRole("heading", { level: 1, name: "Channels" })).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
      .toBe(true);
    await page.screenshot({
      animations: "disabled",
      fullPage: true,
      path: testInfo.outputPath("public-docs-dark-390.png"),
    });
  });

  test.describe("on a touch screen", () => {
    test.use({ hasTouch: true, isMobile: true });

    test("keeps landing tap targets 44px in both directions", async ({ page }) => {
      for (const width of [320, 390, 768]) {
        await page.setViewportSize({ width, height: 844 });
        await page.goto(publicPath(publicUrl!, "/"));
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        const small = await page
          .locator("a[href], button:not([role=switch]), [role=radio]")
          .evaluateAll((nodes) =>
            nodes.flatMap((node) => {
              const box = node.getBoundingClientRect();
              const tooSmall = box.height > 0 && Math.min(box.width, box.height) < 43.5;
              const name = node.getAttribute("aria-label") ?? node.textContent?.trim();
              return tooSmall ? [`${name} ${Math.round(box.width)}x${Math.round(box.height)}`] : [];
            }),
          );
        expect(small, `at ${width}px`).toEqual([]);
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
          `no sideways scroll at ${width}px`,
        ).toBe(true);
      }
    });
  });

  for (const slug of catalog.allowedSlugs) {
    test(`fits the ${slug} guide on a 320px phone`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 720 });
      await page.goto(publicPath(publicUrl!, slug === "index" ? "/docs" : `/docs/${slug}`));
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }

  test("honors native reduced motion for the interactive sample", async ({ page }) => {
    test.setTimeout(60_000);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(publicPath(publicUrl!, "/"));
    expect(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)).toBe(
      true,
    );
    const features = await openShowcase(page);
    await features.getByRole("radio", { name: "TikTok" }).click();
    await features.getByRole("button", { name: "Add to queue", exact: true }).click();
    await features.getByRole("switch", { name: "content:write" }).click();
    await expect(features.getByText("insufficient_api_key_scope")).toBeVisible();
    const travelling = await page.evaluate(() =>
      document.getAnimations().flatMap((animation) => {
        const effect = animation.effect as KeyframeEffect | null;
        const target = effect?.target;
        if (!(target instanceof Element) || !target.closest("#features")) return [];
        const moves = effect!
          .getKeyframes()
          .some((frame) =>
            ["transform", "translate", "scale", "filter", "height", "width"].some(
              (property) => property in frame,
            ),
          );
        return moves ? [target.getAttribute("class") ?? target.tagName] : [];
      }),
    );
    expect(travelling).toEqual([]);
  });
});
