import { expect, test, type Locator, type Page } from "@playwright/test";

import {
  openCalendarPeriod,
  openIsolatedOwnerWorkspace,
  selectPostView,
  waitForWorkspace,
} from "./workspace-session";

async function focusedElementIsFocusVisible(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const active = document.activeElement;
    return active instanceof HTMLElement && active.matches(":focus-visible");
  });
}

async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
    .toBe(true);
}

async function expectKeyboardFocus(page: Page, radio: Locator): Promise<void> {
  await expect(radio).toBeFocused();
  expect(await focusedElementIsFocusVisible(page)).toBe(true);
}

interface HighlightBox {
  left: number;
  width: number;
}

async function sampleHighlightTravel(
  page: Page,
  group: Locator,
  next: Locator,
): Promise<{
  changed: boolean;
  travelledFrames: number;
  offsetFromSelection: HighlightBox;
}> {
  const label = await group.getAttribute("aria-label");
  if (!label) throw new Error("segmented group has no accessible label");

  const sampler = await page.evaluateHandle((groupLabel) => {
    const groupElement = Array.from(
      document.querySelectorAll<HTMLElement>('[role="radiogroup"]'),
    ).find((element) => element.getAttribute("aria-label") === groupLabel);
    const highlight = groupElement?.querySelector<HTMLElement>(':scope > [aria-hidden="true"]');
    if (!groupElement || !highlight) throw new Error("segmented highlight is missing");
    const selected = () =>
      groupElement.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]');
    const measure = () => {
      const { left, width } = highlight.getBoundingClientRect();
      return { left: left - groupElement.getBoundingClientRect().left, width };
    };
    const offsetFromSelection = () => {
      const item = selected()?.getBoundingClientRect();
      const { left, width } = highlight.getBoundingClientRect();
      return { left: left - (item?.left ?? 0), width: width - (item?.width ?? 0) };
    };
    const initial = selected()?.textContent?.trim() ?? null;
    const state = {
      done: false,
      initial,
      from: measure(),
      offsetFromSelection,
      samples: new Array<HighlightBox & { checked: string | null }>(),
    };
    const started = performance.now();
    const frame = (now: number) => {
      state.samples.push({ checked: selected()?.textContent?.trim() ?? null, ...measure() });
      if (now - started < 500) {
        requestAnimationFrame(frame);
      } else {
        state.done = true;
      }
    };
    requestAnimationFrame(frame);
    return state;
  }, label);

  await next.click();
  await expect.poll(() => sampler.evaluate((state) => state.done)).toBe(true);

  return sampler.evaluate((state) => {
    const to = state.samples.at(-1) ?? state.from;
    const isAt = (sample: HighlightBox, box: HighlightBox) =>
      Math.abs(sample.left - box.left) <= 0.5 && Math.abs(sample.width - box.width) <= 0.5;
    return {
      changed: state.samples.some((sample) => sample.checked !== state.initial),
      travelledFrames: state.samples.filter(
        (sample) => !isAt(sample, state.from) && !isAt(sample, to),
      ).length,
      offsetFromSelection: state.offsetFromSelection(),
    };
  });
}

async function waitForSettledSurface(surface: Locator): Promise<void> {
  await expect
    .poll(() =>
      surface.evaluate((element) => {
        const settled = element
          .getAnimations()
          .every((animation) => animation.playState !== "running");
        const scale = getComputedStyle(element).scale;
        return settled && (scale === "none" || scale === "1");
      }),
    )
    .toBe(true);
}

async function segmentedGeometry(
  track: Locator,
): Promise<{ trackHeight: number; itemHeights: number[] }> {
  return track.evaluate((element) => {
    const items = Array.from(
      element.querySelectorAll<HTMLElement>('[role="radio"], [role="tab"], [role="menuitemradio"]'),
    );
    return {
      trackHeight: element.getBoundingClientRect().height,
      itemHeights: items.map((item) => item.getBoundingClientRect().height),
    };
  });
}

test("keeps segmented selection keyboard-complete across Posts and Calendar", async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openIsolatedOwnerWorkspace(page);
  await waitForWorkspace(page);

  const period = await openCalendarPeriod(page);
  const monthRadio = period.getByRole("radio", { name: "Month", exact: true });
  const weekRadio = period.getByRole("radio", { name: "Week", exact: true });
  await expect(period.getByRole("radio", { checked: true })).toHaveCount(1);

  const fineGeometry = await segmentedGeometry(period);
  expect(fineGeometry.trackHeight).toBeCloseTo(28, 0);
  for (const height of fineGeometry.itemHeights) expect(height).toBeCloseTo(24, 0);

  await monthRadio.click();
  await page.keyboard.press("End");
  await expect(weekRadio).toBeChecked();
  await expectKeyboardFocus(page, weekRadio);
  await page.keyboard.press("Home");
  await expect(monthRadio).toBeChecked();
  await expectKeyboardFocus(page, monthRadio);
  await page.keyboard.press("ArrowRight");
  await expect(weekRadio).toBeChecked();
  await expectKeyboardFocus(page, weekRadio);
  await page.keyboard.press("ArrowLeft");
  await expect(monthRadio).toBeChecked();
  await expectKeyboardFocus(page, monthRadio);

  const travel = await sampleHighlightTravel(page, period, weekRadio);
  expect(travel.changed).toBe(true);
  expect(travel.travelledFrames).toBeGreaterThan(0);
  await expect(weekRadio).toBeChecked();
  await page.screenshot({
    animations: "disabled",
    path: testInfo.outputPath("shared-components-calendar-period-keyboard.png"),
  });

  await selectPostView(page, "Grid");
  const gridSurface = page
    .getByRole("article")
    .first()
    .or(page.getByRole("heading", { name: /^No posts (yet|match filters)$/ }));
  await expect(gridSurface).toBeVisible();
  await page.screenshot({
    animations: "disabled",
    path: testInfo.outputPath("shared-components-posts-grid-reduced-motion.png"),
  });

  await page.setViewportSize({ width: 320, height: 568 });
  await expectNoHorizontalOverflow(page);
  await page.screenshot({
    animations: "disabled",
    path: testInfo.outputPath("shared-components-posts-phone-320x568.png"),
    fullPage: true,
  });

  await page.setViewportSize({ width: 1440, height: 1000 });
  const reducedPeriod = await openCalendarPeriod(page);
  const reducedWeek = reducedPeriod.getByRole("radio", { name: "Week", exact: true });
  await reducedPeriod.getByRole("radio", { name: "Month", exact: true }).click();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.evaluate(() => {
    const { promise, resolve } = Promise.withResolvers<void>();
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    return promise;
  });
  const liveReduced = await sampleHighlightTravel(page, reducedPeriod, reducedWeek);
  expect(liveReduced.changed).toBe(true);
  expect(liveReduced.travelledFrames).toBe(0);
  expect(liveReduced.offsetFromSelection.left).toBeCloseTo(0, 0);
  expect(liveReduced.offsetFromSelection.width).toBeCloseTo(0, 0);
  await expect(reducedWeek).toBeChecked();
});

test.describe("reduced motion segmented travel", () => {
  test.use({ reducedMotion: "reduce" });

  test("commits the selection without rendered travel", async ({ page }, testInfo) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await openIsolatedOwnerWorkspace(page);
    await waitForWorkspace(page);
    expect(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)).toBe(
      true,
    );

    const period = await openCalendarPeriod(page);
    const weekRadio = period.getByRole("radio", { name: "Week", exact: true });
    const travel = await sampleHighlightTravel(page, period, weekRadio);
    expect(travel.changed).toBe(true);
    expect(travel.travelledFrames).toBe(0);
    expect(travel.offsetFromSelection.left).toBeCloseTo(0, 0);
    expect(travel.offsetFromSelection.width).toBeCloseTo(0, 0);
    await expect(weekRadio).toBeChecked();
    await selectPostView(page, "Grid");
    await expect(
      page
        .getByRole("article")
        .first()
        .or(page.getByRole("heading", { name: /^No posts (yet|match filters)$/ })),
    ).toBeVisible();
    await page.screenshot({
      animations: "disabled",
      path: testInfo.outputPath("shared-components-posts-grid-reduced-motion.png"),
    });
  });
});

test("keeps centered dialog dismissal and destructive focus distinct", async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  const { profileName } = await openIsolatedOwnerWorkspace(page);
  await page.goto("/channels");
  await expect(page.getByRole("heading", { name: "Channels", exact: true })).toBeVisible();
  await page.getByRole("tab", { name: /Brand Profiles/ }).click();

  const editTrigger = page.getByRole("button", { name: `Edit ${profileName}`, exact: true });
  await expect(editTrigger).toBeVisible();
  await editTrigger.click();
  const editor = page.getByRole("dialog", { name: "Update Brand Profile", exact: true });
  await expect(editor).toBeVisible();
  await expect(editor.getByRole("button", { name: "Close", exact: true })).toBeVisible();
  await page.screenshot({
    animations: "disabled",
    path: testInfo.outputPath("shared-components-dialog-desktop.png"),
  });

  await page.keyboard.press("Escape");
  await expect(editor).toBeHidden();
  await expect(editTrigger).toBeFocused();

  await editTrigger.click();
  await expect(editor).toBeVisible();
  await page
    .locator('[data-dialog-backdrop][data-state="open"]')
    .click({ position: { x: 8, y: 8 } });
  await expect(editor).toBeHidden();
  await expect(editTrigger).toBeFocused();

  await editTrigger.click();
  await expect(editor).toBeVisible();
  const deleteTrigger = editor.getByRole("button", { name: "Delete profile", exact: true });
  await deleteTrigger.click();
  const confirmation = page.getByRole("alertdialog", {
    name: "Delete Brand Profile",
    exact: true,
  });
  const cancel = confirmation.getByRole("button", { name: "Cancel", exact: true });
  await expect(confirmation).toBeVisible();
  await expect(cancel).toBeFocused();
  await page.screenshot({
    animations: "disabled",
    path: testInfo.outputPath("shared-components-alert-desktop.png"),
  });

  await page.mouse.click(8, 8);
  await expect(confirmation).toBeHidden();
  await expect(editor).toBeVisible();
  await expect(deleteTrigger).toBeFocused();
  await deleteTrigger.click();
  await expect(cancel).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(confirmation).toBeHidden();
  await expect(editor).toBeVisible();
  await expect(deleteTrigger).toBeFocused();
  await page.screenshot({
    animations: "disabled",
    path: testInfo.outputPath("shared-components-dialog-after-cancel.png"),
  });

  await page.keyboard.press("Escape");
  await expect(editor).toBeHidden();
  await expect(editTrigger).toBeFocused();

  await page.setViewportSize({ width: 320, height: 480 });
  await editTrigger.click();
  await expect(editor).toBeVisible();
  await waitForSettledSurface(editor);
  const box = await editor.boundingBox();
  expect(box).not.toBeNull();
  expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
  expect(box?.y ?? -1).toBeGreaterThanOrEqual(0);
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(320.5);
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(480.5);
  await expectNoHorizontalOverflow(page);
  await page.screenshot({
    animations: "disabled",
    path: testInfo.outputPath("shared-components-dialog-phone-320x480.png"),
  });

  await page.setViewportSize({ width: 320, height: 568 });
  const actionRegion = editor.locator("[data-brand-profile-dialog-actions]");
  const submitAction = editor.getByRole("button", { name: "Update profile", exact: true });
  await expect(actionRegion).toBeVisible();
  await expect(submitAction).toBeInViewport({ ratio: 1 });
  await expect(deleteTrigger).toBeInViewport({ ratio: 1 });
  await expect
    .poll(() =>
      editor.evaluate((element) => {
        const region = element.querySelector<HTMLElement>("[data-brand-profile-dialog-actions]");
        return Boolean(region && element.style.scrollPaddingBottom === `${region.offsetHeight}px`);
      }),
    )
    .toBe(true);

  const pinnedContract = await editor.evaluate((element) => {
    const region = element.querySelector<HTMLElement>("[data-brand-profile-dialog-actions]");
    const surface = getComputedStyle(element);
    const box = element.getBoundingClientRect();
    const swatches = Array.from(element.querySelectorAll<HTMLElement>('[role="radio"]'));
    const rects = swatches.map((swatch) => swatch.getBoundingClientRect());
    return {
      backgroundColor: region ? getComputedStyle(region).backgroundColor : "",
      contentLeft: box.left + parseFloat(surface.paddingLeft) + 0.5,
      contentRight: box.right - parseFloat(surface.paddingRight) - 0.5,
      minSwatchLeft: Math.min(...rects.map((rect) => rect.left)),
      maxSwatchRight: Math.max(...rects.map((rect) => rect.right)),
      regionHeight: region?.offsetHeight ?? 0,
      swatchCount: swatches.length,
      scrollPaddingBottom: element.style.scrollPaddingBottom,
      scrollTop: element.scrollTop,
    };
  });
  expect(pinnedContract.swatchCount).toBe(51);
  expect(pinnedContract.scrollTop).toBe(0);
  expect(pinnedContract.minSwatchLeft).toBeGreaterThanOrEqual(pinnedContract.contentLeft);
  expect(pinnedContract.maxSwatchRight).toBeLessThanOrEqual(pinnedContract.contentRight);
  expect(pinnedContract.backgroundColor).toMatch(/^rgb/);
  expect(pinnedContract.backgroundColor).not.toMatch(/rgba\([^)]*,\s*0(?:\.\d+)?\)$/);
  expect(pinnedContract.scrollPaddingBottom).toBe(`${pinnedContract.regionHeight}px`);

  await editor.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  await expect
    .poll(() =>
      editor.evaluate(
        (element) => element.scrollTop + element.clientHeight >= element.scrollHeight - 1,
      ),
    )
    .toBe(true);
  const maxScrollContract = await editor.evaluate((element) => {
    const region = element.querySelector<HTMLElement>("[data-brand-profile-dialog-actions]");
    const swatches = Array.from(element.querySelectorAll<HTMLElement>('[role="radio"]'));
    const lastSwatch = swatches.at(-1)?.getBoundingClientRect();
    return {
      lastSwatchBottom: lastSwatch?.bottom ?? Number.POSITIVE_INFINITY,
      regionTop: region?.getBoundingClientRect().top ?? Number.NEGATIVE_INFINITY,
    };
  });
  expect(maxScrollContract.lastSwatchBottom).toBeLessThanOrEqual(maxScrollContract.regionTop + 1);
  await expect(editor.getByRole("radio").last()).toBeInViewport();
  await page.screenshot({
    animations: "disabled",
    path: testInfo.outputPath("shared-components-dialog-pinned-320x568.png"),
  });

  await editor.evaluate((element) => {
    element.scrollTop = 0;
  });
  const swatches = editor.getByRole("radio");
  await swatches.first().focus();
  await expect.poll(() => editor.evaluate((element) => element.scrollTop)).toBe(0);
  await page.keyboard.press("End");
  const lastSwatch = swatches.last();
  await expect(lastSwatch).toBeChecked();
  await expect(lastSwatch).toBeFocused();
  await expect
    .poll(() =>
      editor.evaluate((element) => {
        const region = element.querySelector<HTMLElement>("[data-brand-profile-dialog-actions]");
        const active = document.activeElement as HTMLElement | null;
        if (!active || !region) return false;
        return active.getBoundingClientRect().bottom <= region.getBoundingClientRect().top + 1;
      }),
    )
    .toBe(true);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(submitAction).toBeInViewport({ ratio: 1 });
  await expect(deleteTrigger).toBeInViewport({ ratio: 1 });
  await expectNoHorizontalOverflow(page);
  await page.screenshot({
    animations: "disabled",
    path: testInfo.outputPath("shared-components-dialog-pinned-390x844.png"),
  });
  await page.setViewportSize({ width: 320, height: 400 });
  await expect(actionRegion).toBeInViewport();
  await expect(submitAction).toBeInViewport({ ratio: 1 });

  await page.keyboard.press("Escape");
  await expect(editor).toBeHidden();
  await expect(editTrigger).toBeFocused();

  await page.evaluate(() => {
    localStorage.setItem("medias.theme", "dark");
    document.cookie = "medias-theme=dark; Path=/; Max-Age=31536000; SameSite=Lax";
  });
  await page.reload();
  await expect(page.getByRole("heading", { name: "Channels", exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("tab", { name: /Brand Profiles/ }).click();
  await editTrigger.click();
  await expect(editor).toBeVisible();
  await expect(actionRegion).toBeVisible();
  await expect(submitAction).toBeInViewport({ ratio: 1 });
  await expect
    .poll(() =>
      editor.locator("[data-brand-profile-dialog-actions]").evaluate((element) => {
        const fill = getComputedStyle(element).backgroundColor;
        return fill.startsWith("rgb") && !fill.endsWith(", 0)");
      }),
    )
    .toBe(true);
  await page.screenshot({
    animations: "disabled",
    path: testInfo.outputPath("shared-components-dialog-pinned-dark-390x844.png"),
  });
});

test.describe("coarse pointer segmented chrome", () => {
  test.use({ hasTouch: true });

  test("keeps segmented targets coarse-sized and the scroll origin reachable", async ({
    page,
  }, testInfo) => {
    test.setTimeout(120_000);
    expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(true);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await openIsolatedOwnerWorkspace(page);
    await waitForWorkspace(page);

    const period = await openCalendarPeriod(page);
    await expect(period.getByRole("radio")).toHaveCount(2);
    const postsGeometry = await segmentedGeometry(period);
    expect(postsGeometry.trackHeight).toBeGreaterThanOrEqual(47.5);
    for (const height of postsGeometry.itemHeights) {
      expect(height).toBeGreaterThanOrEqual(43.5);
    }
    await page.screenshot({
      animations: "disabled",
      path: testInfo.outputPath("shared-components-coarse-posts-1440.png"),
    });

    const accountTrigger = page.getByRole("button", { name: "Account menu", exact: true });
    await accountTrigger.click();
    const accountMenu = page.getByRole("menu", { name: "Account menu", exact: true });
    const themeGroup = accountMenu.getByRole("group", { name: "Theme", exact: true });
    await expect(themeGroup.getByRole("menuitemradio")).toHaveCount(3);
    await waitForSettledSurface(accountMenu);
    const themeGeometry = await segmentedGeometry(themeGroup);
    expect(themeGeometry.trackHeight).toBeGreaterThanOrEqual(43.5);
    for (const height of themeGeometry.itemHeights) {
      expect(height).toBeGreaterThanOrEqual(43);
    }
    await page.screenshot({
      animations: "disabled",
      path: testInfo.outputPath("shared-components-coarse-account-theme.png"),
    });
    await page.keyboard.press("Escape");
    await expect(accountTrigger).toBeFocused();

    await page.goto("/channels");
    const channelTabs = page.getByRole("tablist", {
      name: "Channel directory sections",
      exact: true,
    });
    await expect(channelTabs).toBeVisible();
    const tabGeometry = await segmentedGeometry(channelTabs);
    expect(tabGeometry.trackHeight).toBeGreaterThanOrEqual(43.5);
    for (const height of tabGeometry.itemHeights) {
      expect(height).toBeGreaterThanOrEqual(43.5);
    }
    await page.screenshot({
      animations: "disabled",
      path: testInfo.outputPath("shared-components-coarse-channels-tabs.png"),
    });

    await page.goto("/settings?section=language");
    const languageTrack = page.getByRole("radiogroup", { name: "Language", exact: true });
    await expect(languageTrack).toBeVisible();
    await page.setViewportSize({ width: 320, height: 568 });
    await expect
      .poll(() => languageTrack.evaluate((track) => track.scrollWidth > track.clientWidth + 1))
      .toBe(true);

    const startGeometry = await languageTrack.evaluate((track) => {
      const items = Array.from(track.querySelectorAll<HTMLElement>('[role="radio"]'));
      const trackBox = track.getBoundingClientRect();
      return {
        scrollLeft: track.scrollLeft,
        trackLeft: trackBox.left,
        firstLeft: items[0]?.getBoundingClientRect().left ?? Number.NEGATIVE_INFINITY,
        heights: items.map((item) => item.getBoundingClientRect().height),
      };
    });
    expect(startGeometry.scrollLeft).toBe(0);
    expect(startGeometry.firstLeft).toBeGreaterThanOrEqual(startGeometry.trackLeft - 0.5);
    for (const height of startGeometry.heights) {
      expect(height).toBeGreaterThanOrEqual(43.5);
    }

    await languageTrack.evaluate((track) => {
      track.scrollLeft = track.scrollWidth;
    });
    await expect.poll(() => languageTrack.evaluate((track) => track.scrollLeft)).toBeGreaterThan(0);
    const endGeometry = await languageTrack.evaluate((track) => {
      const items = Array.from(track.querySelectorAll<HTMLElement>('[role="radio"]'));
      const trackBox = track.getBoundingClientRect();
      const last = items.at(-1)?.getBoundingClientRect();
      return {
        lastLeft: last?.left ?? Number.POSITIVE_INFINITY,
        lastRight: last?.right ?? Number.POSITIVE_INFINITY,
        trackLeft: trackBox.left,
        trackRight: trackBox.right,
      };
    });
    expect(endGeometry.lastLeft).toBeGreaterThanOrEqual(endGeometry.trackLeft - 0.5);
    expect(endGeometry.lastRight).toBeLessThanOrEqual(endGeometry.trackRight + 0.5);

    await expectNoHorizontalOverflow(page);
    await page.screenshot({
      animations: "disabled",
      path: testInfo.outputPath("shared-components-coarse-language-320x568.png"),
    });
  });
});

test("persists the implemented interface language across a reload", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openIsolatedOwnerWorkspace(page);

  await page.goto("/settings?section=language");
  const track = page.getByRole("radiogroup", { name: "Language", exact: true });
  await expect(track).toBeVisible();
  await track.getByRole("radio", { name: "Deutsch", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
  await expect(
    page.getByRole("heading", { name: "Schnittstellensprache", exact: true }),
  ).toBeVisible();
  await expect(
    page.locator("aside").getByRole("link", { name: "Beiträge", exact: true }),
  ).toBeVisible();

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
  await expect(
    page.getByRole("heading", { name: "Schnittstellensprache", exact: true }),
  ).toBeVisible();
  await expect(
    page.locator("aside").getByRole("link", { name: "Beiträge", exact: true }),
  ).toBeVisible();

  await page
    .getByRole("radiogroup", { name: "Sprache", exact: true })
    .getByRole("radio", { name: "English", exact: true })
    .click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(
    page.getByRole("heading", { name: "Interface language", exact: true }),
  ).toBeVisible();
  await expect(
    page.locator("aside").getByRole("link", { name: "Posts", exact: true }),
  ).toBeVisible();
});
