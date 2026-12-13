// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it } from "vite-plus/test";

import { I18nProvider } from "@/lib/i18n";

import { BackupCodesPanel } from "./backup-codes-panel";

afterEach(cleanup);

it("clears the copy confirmation when replacement codes arrive", async () => {
  const view = render(
    <I18nProvider>
      <BackupCodesPanel busy={false} codes={["first-one", "first-two"]} />
    </I18nProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Copy backup codes" }));
  await waitFor(() => expect(screen.getByText("Backup codes copied.")).toBeVisible());

  view.rerender(
    <I18nProvider>
      <BackupCodesPanel busy={false} codes={["replacement-one", "replacement-two"]} />
    </I18nProvider>,
  );

  expect(screen.queryByText("Backup codes copied.")).toBeNull();
  expect(screen.getByText(/replacement-one/)).toBeVisible();
});
