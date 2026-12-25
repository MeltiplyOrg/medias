import assert from "node:assert/strict";
import { expect } from "@playwright/test";

const fixture = "frontend/app/e2e/fixtures/composer-blue.png";

async function openComposer(browser, origin, viewport) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  await page.goto(`${origin}/posts`);
  await page.getByRole("button", { name: "Reject optional", exact: true }).click();
  const create = page.getByRole("button", { name: "Create post", exact: true });
  await create.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByPlaceholder("What do you want to publish?")).toBeVisible();
  return { context, page, create };
}

async function verifyToastAndFocus(browser, origin) {
  const { context, page, create } = await openComposer(browser, origin, {
    width: 1280,
    height: 720,
  });
  try {
    await page.getByRole("button", { name: "Choose Brand Profiles" }).click();
    await page.getByRole("menuitemcheckbox", { name: /Alpha Brand/ }).click();
    await page.keyboard.press("Escape");
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Add Media" }).click();
    await (await chooser).setFiles([fixture, fixture]);
    const toast = page.locator(".tst").filter({ hasText: "already attached" }).last();
    await expect(toast).toBeVisible();
    await expect
      .poll(() =>
        toast.evaluate((element) => {
          const box = element.getBoundingClientRect();
          const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
          return element.contains(top);
        }),
      )
      .toBe(true);
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await page.getByRole("button", { name: "Discard", exact: true }).click();
    await expect(page.getByPlaceholder("What do you want to publish?")).toHaveCount(0);
    await expect(create).toBeVisible();
  } finally {
    await context.close();
  }
}

async function verifyFocusReturn(browser, origin) {
  const { context, page, create } = await openComposer(browser, origin, {
    width: 1280,
    height: 720,
  });
  try {
    await page.keyboard.press("Escape");
    await expect(create).toBeFocused();
  } finally {
    await context.close();
  }
}

async function verifyPhonePreviewPill(browser, origin) {
  const { context, page } = await openComposer(browser, origin, { width: 390, height: 844 });
  try {
    await page.getByRole("radio", { name: "Schedule", exact: true }).click();
    const preview = page.getByRole("button", { name: "Preview", exact: true });
    await expect(preview).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(() => {
          const body = document.querySelector("[data-side-dialog-body]");
          body.scrollTop = body.scrollHeight;
          const pill = document.querySelector("[data-island]").getBoundingClientRect();
          return [...body.querySelectorAll("button, input")].filter((control) => {
            const box = control.getBoundingClientRect();
            return (
              box.width > 0 &&
              box.bottom > pill.top &&
              box.top < pill.bottom &&
              box.right > pill.left &&
              box.left < pill.right
            );
          }).length;
        }),
      )
      .toBe(0);
  } finally {
    await context.close();
  }
}

async function verifyOnlyContentScrolls(browser, origin) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  try {
    await page.goto(`${origin}/analytics`);
    await expect(page.getByRole("button", { name: "Reject optional", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Reject optional", exact: true }).click();
    await expect(page.getByText("Performance over time").first()).toBeAttached();
    await expect
      .poll(() =>
        page.evaluate(
          () => document.scrollingElement.scrollHeight - document.scrollingElement.clientHeight,
        ),
      )
      .toBe(0);
  } finally {
    await context.close();
  }
}

async function verifyTabGlide(browser, origin) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  try {
    await page.goto(`${origin}/analytics`);
    await page.getByRole("button", { name: "Reject optional", exact: true }).click();
    await expect(page.getByText("Performance over time").first()).toBeAttached();
    const passed = await page
      .locator('[role="tablist"]')
      .first()
      .evaluate(async (list) => {
        const pill = list.querySelector(':scope > [aria-hidden="true"]');
        const target = [...list.querySelectorAll('[role="tab"]')].at(-1);
        const from = pill.getBoundingClientRect().left;
        const arrives = () => target.getBoundingClientRect().left;
        const frames = [from];
        await new Promise((resolve) => {
          let still = 0;
          const record = () => {
            const left = pill.getBoundingClientRect().left;
            still = Math.abs(left - frames.at(-1)) < 0.1 ? still + 1 : 0;
            frames.push(left);
            if ((still > 20 && Math.abs(left - arrives()) < 2) || frames.length > 900) resolve();
            else requestAnimationFrame(record);
          };
          requestAnimationFrame(record);
          target.click();
        });
        const to = target.getBoundingClientRect().left;
        return Math.max(...frames.map((left) => Math.max(from - left, left - to)));
      });
    assert.ok(passed < 8, `the tab highlight passed its destination by ${passed}px`);
  } finally {
    await context.close();
  }
}

async function verifyGridStaysPut(browser, origin) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.addInitScript(() => {
    window.shifted = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries())
        if (!entry.hadRecentInput) window.shifted += entry.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  const page = await context.newPage();
  try {
    await page.goto(`${origin}/posts`);
    await expect(page.getByRole("article").first()).toContainText("Alpha");
    await page.waitForFunction(
      () =>
        document.querySelectorAll('[role="article"]').length >= 24 &&
        [...document.images].every(
          (image) => image.complete || image.getBoundingClientRect().top > innerHeight,
        ),
    );
    const shifted = await page.evaluate(() => window.shifted);
    assert.ok(shifted < 0.05, `the Post grid shifted by ${shifted} while loading`);
  } finally {
    await context.close();
  }
}

export async function verifyComposerOverlays(browser, origin) {
  await verifyGridStaysPut(browser, origin);
  await verifyTabGlide(browser, origin);
  await verifyOnlyContentScrolls(browser, origin);
  await verifyToastAndFocus(browser, origin);
  await verifyFocusReturn(browser, origin);
  await verifyPhonePreviewPill(browser, origin);
}
