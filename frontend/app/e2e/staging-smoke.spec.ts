import { expect, test } from "@playwright/test";

const authenticatedRoutes = [
  ["/posts", "textbox", "Search posts...", "Create new post"],
  ["/channels", "textbox", "Search accounts", "No channels connected yet"],
] as const;

test("loads every authenticated product route", async ({ page }) => {
  for (const [route, role, searchLabel, emptyMessage] of authenticatedRoutes) {
    await page.goto(route);
    await expect(page).toHaveURL(new RegExp(`${route}(?:\\?|$)`));
    const search = page.getByRole(role, { name: searchLabel, exact: true });
    await expect(search.or(page.getByText(emptyMessage, { exact: true }))).toBeVisible();
  }
});

test("exercises safe authenticated controls without creating business data", async ({ page }) => {
  await page.goto("/channels");
  const search = page.getByRole("textbox", { name: "Search accounts", exact: true });
  const empty = page.getByText("No channels connected yet", { exact: true });
  await expect(search.or(empty)).toBeVisible();
  test.skip(await empty.isVisible(), "The staging workspace has no channels to filter");
  await search.fill("staging-smoke-no-matching-account");
  await expect(search).toHaveValue("staging-smoke-no-matching-account");
  await page.getByRole("button", { name: "Clear all", exact: true }).click();
  await expect(search).toHaveValue("");
});
