import { expect, test, type Browser } from "@playwright/test";

import { signIn, waitForWorkspace } from "./workspace-session";

const password = "MediasLocal1!";

async function openSeededAccount(browser: Browser, email: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signIn(page, { email, name: email, password });
  await waitForWorkspace(page);
  return { context, page };
}

async function switchWorkspace(page: import("@playwright/test").Page, workspaceName: string) {
  const trigger = page.getByRole("button", { name: "Switch workspace", exact: true });
  await expect(trigger).toBeVisible({ timeout: 30_000 });
  if ((await trigger.textContent())?.includes(workspaceName)) return;
  await trigger.click();
  await page.getByRole("menuitem", { name: new RegExp(workspaceName) }).click();
  await expect(trigger).toContainText(workspaceName, { timeout: 30_000 });
  await waitForWorkspace(page);
}

async function openAdministration(page: import("@playwright/test").Page, workspaceName?: string) {
  if (workspaceName) await switchWorkspace(page, workspaceName);
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Administration", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Administration", exact: true })).toBeVisible();
}

test("limits installation lifecycle controls to the Installation Owner", async ({ browser }) => {
  const admin = await openSeededAccount(browser, "beta@medias.local");
  await openAdministration(admin.page, "Alpha Creator's workspace");
  await expect(admin.page.getByText("gamma@medias.local")).toBeVisible();
  await expect(admin.page.getByText("epsilon@medias.local")).toBeVisible();
  await expect(admin.page.getByText("Suspended", { exact: true })).toBeVisible();
  await expect(admin.page.getByRole("button", { name: "Invite" })).toBeVisible();
  await expect(
    admin.page.getByRole("switch", { name: "Toggle active state for Gamma Editor" }),
  ).toBeDisabled();
  await expect(admin.page.getByRole("button", { name: "Suspend", exact: true })).toHaveCount(0);
  await expect(admin.page.getByRole("button", { name: "Reactivate", exact: true })).toHaveCount(0);
  await expect(admin.page.getByRole("button", { name: "Delete", exact: true })).toHaveCount(0);
  await admin.page.getByRole("tab", { name: "Workspace" }).click();
  await expect(admin.page.getByRole("button", { name: "Transfer ownership" })).toHaveCount(0);
  await admin.page.getByRole("tab", { name: "Audit" }).click();
  await expect(
    admin.page.getByText(
      "Administrative actions are recorded with the actor, target, and request id.",
    ),
  ).toBeVisible();
  await admin.context.close();

  const owner = await openSeededAccount(browser, "alpha@medias.local");
  await openAdministration(owner.page);
  await expect(
    owner.page.getByRole("switch", { name: "Toggle active state for Epsilon Suspended" }),
  ).not.toBeChecked();
  await owner.page.getByRole("button", { name: "Actions for Gamma Editor" }).click();
  await expect(owner.page.getByRole("menuitem", { name: "Delete account" })).toBeVisible();
  await owner.page.keyboard.press("Escape");
  await owner.page.getByRole("tab", { name: "Workspace" }).click();
  await expect(owner.page.getByRole("button", { name: "Transfer ownership" })).toBeVisible();
  await owner.context.close();
});

for (const [role, email] of [
  ["Editor", "gamma@medias.local"],
  ["Viewer", "delta@medias.local"],
] as const) {
  test(`hides administration from a ${role}`, async ({ browser }) => {
    const { context, page } = await openSeededAccount(browser, email);
    await page.goto("/settings");
    await expect(page.getByRole("heading", { name: "Appearance", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Administration", exact: true })).toHaveCount(0);
    await expect(page.getByRole("tab", { name: "Members" })).toHaveCount(0);
    await context.close();
  });
}
