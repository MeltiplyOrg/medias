// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { writeCookieConsent } from "@medias/ui/cookie-consent";
import { FilterChecklist } from "@medias/ui/dropdown-menu";
import { SideDialog } from "@medias/ui/side-dialog";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  TopToolbarFilterChip,
  TopToolbarFilters,
  TopToolbarSearch,
  TopToolbarReset,
} from "@/components/layout/top-toolbar";
import { I18nProvider, loadLanguage } from "@/lib/i18n";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  document.cookie = "medias-consent=; Path=/; Max-Age=0";
  document.documentElement.lang = "en";
});

describe("collection toolbar interactions", () => {
  it("clears a localized search, restores filter disclosure focus, and animates the close", async () => {
    writeCookieConsent({ functional: true });
    window.localStorage.setItem("medias.language", "es");
    await loadLanguage("es");
    const onChange = vi.fn();
    render(
      <I18nProvider>
        <TopToolbarSearch value="medias" onChange={onChange} placeholder="Search posts" />
        <TopToolbarFilters
          activeCount={1}
          onClearAll={vi.fn()}
          fields={[
            {
              id: "status",
              label: "Status",
              active: true,
              onClear: vi.fn(),
              control: <button type="button">Status choices</button>,
            },
          ]}
        />
      </I18nProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Limpiar búsqueda" }));
    expect(onChange).toHaveBeenCalledWith("");
    const filter = screen.getByText("Filtrar").closest("summary");
    expect(filter).not.toBeNull();
    fireEvent.click(filter!);
    expect(screen.getByText("Status choices")).toBeVisible();
    fireEvent.keyDown(filter!.parentElement!, { key: "Escape" });
    expect(filter).toHaveFocus();
    const panel = document.querySelector<HTMLElement>("[data-menu-surface]");
    expect(panel?.dataset.state).toBe("closed");
    await vi.waitFor(() => expect(filter!.parentElement).not.toHaveAttribute("open"));
  });

  it("removes a single active chip and resets all filters only when requested", () => {
    const onClear = vi.fn();
    const onReset = vi.fn();
    render(
      <>
        <TopToolbarFilterChip label="Instagram" onClear={onClear} />
        <TopToolbarReset hasActiveFilters onReset={onReset} />
      </>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Clear Instagram filter" }));
    expect(onClear).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
    expect(onReset).toHaveBeenCalledOnce();
  });

  it("keeps the filter panel open when Escape closes a nested filter menu", async () => {
    render(
      <I18nProvider>
        <TopToolbarFilters
          activeCount={0}
          onClearAll={vi.fn()}
          fields={[
            {
              id: "status",
              label: "Post status",
              active: true,
              onClear: vi.fn(),
              control: (
                <FilterChecklist
                  label="Post status"
                  value={[]}
                  onValueChange={vi.fn()}
                  options={[
                    { value: "draft", label: "Drafts" },
                    { value: "published", label: "Published" },
                  ]}
                  trigger={<button type="button">All statuses</button>}
                />
              ),
            },
          ]}
        />
      </I18nProvider>,
    );

    const filterSummary = screen.getByText("Filter").closest("summary");
    expect(filterSummary).not.toBeNull();
    fireEvent.click(filterSummary!);
    const panel = screen.getByRole("group", { name: "Filters" });
    expect(panel).toHaveAttribute("data-state", "open");

    fireEvent.click(screen.getByRole("button", { name: "All statuses" }));
    const menu = await screen.findByRole("menu", { name: "Post status" });
    expect(menu).toBeVisible();

    fireEvent.keyDown(menu, { key: "Escape" });
    await vi.waitFor(() => expect(screen.queryByRole("menu", { name: "Post status" })).toBeNull());
    expect(panel).toHaveAttribute("data-state", "open");
    expect(filterSummary!.parentElement).toHaveAttribute("open");

    fireEvent.keyDown(panel, { key: "Escape" });
    expect(panel).toHaveAttribute("data-state", "closed");
    await vi.waitFor(() => expect(filterSummary!.parentElement).not.toHaveAttribute("open"));
  });

  it("closes the toolbar filter panel on Escape before closing an open SideDialog", async () => {
    function Fixture() {
      const [drawerOpen, setDrawerOpen] = useState(true);
      return (
        <I18nProvider>
          <TopToolbarFilters
            activeCount={0}
            onClearAll={vi.fn()}
            fields={[
              {
                id: "status",
                label: "Status",
                active: true,
                onClear: vi.fn(),
                control: <button type="button">Status choices</button>,
              },
            ]}
          />
          <SideDialog open={drawerOpen} onOpenChange={setDrawerOpen} title="Post details">
            <p>Drawer body</p>
          </SideDialog>
        </I18nProvider>
      );
    }

    render(<Fixture />);
    expect(screen.getByRole("dialog", { name: "Post details" })).toBeVisible();

    const filterSummary = screen.getByText("Filter").closest("summary");
    expect(filterSummary).not.toBeNull();
    fireEvent.click(filterSummary!);
    const panel = screen.getByRole("group", { name: "Filters" });
    expect(panel).toHaveAttribute("data-state", "open");

    fireEvent.keyDown(panel, { key: "Escape" });
    expect(panel).toHaveAttribute("data-state", "closed");
    expect(screen.getByRole("dialog", { name: "Post details" })).toBeVisible();

    fireEvent.keyDown(filterSummary!, { key: "Escape" });
    await vi.waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Post details" })).toBeNull(),
    );
  });
});
