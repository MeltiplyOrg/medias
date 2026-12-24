// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { writeCookieConsent } from "@medias/ui/cookie-consent";
import { Button } from "@medias/ui/button";
import { FilterChecklist } from "@medias/ui/dropdown-menu";
import { ChoiceList } from "@medias/ui/listbox";
import type { MorphPanel } from "@medias/ui/morph-popover";
import { SideDialog } from "@medias/ui/side-dialog";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { TopToolbarFilters, TopToolbarSearch } from "@/components/layout/top-toolbar";
import { I18nProvider, loadLanguage } from "@/lib/i18n";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  document.cookie = "medias-consent=; Path=/; Max-Age=0";
  document.documentElement.lang = "en";
});

const statusField = {
  id: "status",
  label: "Status",
  control: <span>Status choices</span>,
};

function viewPanel(onSelect: (value: string) => void): MorphPanel {
  return {
    id: "view",
    label: "Layout",
    trigger: <Button>Layout</Button>,
    content: (close) => (
      <ChoiceList
        label="Layout"
        value="grid"
        options={[
          { value: "table", label: "Table", icon: null },
          { value: "grid", label: "Grid", icon: null },
        ]}
        onSelect={(value) => {
          onSelect(value);
          close();
        }}
      />
    ),
  };
}

describe("collection toolbar interactions", () => {
  it("moves between neighbouring popups without closing the surface", async () => {
    render(
      <I18nProvider>
        <TopToolbarFilters
          activeCount={0}
          onClearAll={vi.fn()}
          fields={[statusField]}
          beside={viewPanel(vi.fn())}
        />
      </I18nProvider>,
    );
    const filter = screen.getByRole("button", { name: "Filter" });
    const layout = screen.getByRole("button", { name: "Layout" });

    fireEvent.click(filter);
    const surface = await screen.findByRole("dialog", { name: "Filter" });
    fireEvent.click(layout);
    expect(await screen.findByRole("dialog", { name: "Layout" })).toBe(surface);
    expect(layout).toHaveAttribute("aria-expanded", "true");
    expect(filter).toHaveAttribute("aria-expanded", "false");
    await waitFor(() => expect(screen.getByRole("option", { name: "Grid" })).toHaveFocus());
    await waitFor(() => expect(screen.queryByText("Status choices")).toBeNull());

    fireEvent.click(filter);
    expect(await screen.findByRole("dialog", { name: "Filter" })).toBe(surface);
    fireEvent.keyDown(surface, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(filter).toHaveFocus();
  });

  it.each([
    ["click", "Table", "table"],
    ["click", "Grid", "grid"],
    ["Enter", "Table", "table"],
    ["Enter", "Grid", "grid"],
  ])("chooses on %s of %s, closing the popup", async (input, name, value) => {
    const onSelect = vi.fn();
    render(
      <I18nProvider>
        <TopToolbarFilters
          activeCount={0}
          onClearAll={vi.fn()}
          fields={[statusField]}
          beside={viewPanel(onSelect)}
        />
      </I18nProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Layout" }));
    const option = await screen.findByRole("option", { name });

    if (input === "click") {
      fireEvent.click(option);
    } else {
      option.focus();
      fireEvent.keyDown(option, { key: "Enter" });
    }

    expect(onSelect).toHaveBeenCalledExactlyOnceWith(value);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("clears a localized search and returns focus to the filter trigger on Escape", async () => {
    writeCookieConsent({ functional: true });
    window.localStorage.setItem("medias.language", "es");
    await loadLanguage("es");
    const onChange = vi.fn();
    render(
      <I18nProvider>
        <TopToolbarSearch value="medias" onChange={onChange} placeholder="Search posts" />
        <TopToolbarFilters activeCount={0} onClearAll={vi.fn()} fields={[statusField]} />
      </I18nProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Limpiar búsqueda" }));
    expect(onChange).toHaveBeenCalledWith("");
    const trigger = screen.getByRole("button", { name: "Filtrar" });
    trigger.focus();
    fireEvent.click(trigger);
    expect(await screen.findByText("Status choices")).toBeVisible();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByText("Status choices")).toBeNull());
    expect(trigger).toHaveFocus();
  });

  it("offers one reset, only while a filter is active", () => {
    const onClearAll = vi.fn();
    const view = render(
      <I18nProvider>
        <TopToolbarFilters activeCount={0} onClearAll={onClearAll} fields={[statusField]} />
      </I18nProvider>,
    );
    expect(screen.queryByRole("button", { name: "Reset filters" })).toBeNull();

    view.rerender(
      <I18nProvider>
        <TopToolbarFilters activeCount={2} onClearAll={onClearAll} fields={[statusField]} />
      </I18nProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Reset filters" }));
    expect(onClearAll).toHaveBeenCalledOnce();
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

    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    fireEvent.click(await screen.findByRole("button", { name: "All statuses" }));
    const menu = await screen.findByRole("menu", { name: "Post status" });
    expect(menu).toBeVisible();

    fireEvent.keyDown(menu, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu", { name: "Post status" })).toBeNull());
    expect(screen.getByRole("button", { name: "All statuses" })).toBeInTheDocument();
  });

  it("closes the filter panel on Escape before closing an open SideDialog", async () => {
    function Fixture() {
      const [drawerOpen, setDrawerOpen] = useState(true);
      return (
        <I18nProvider>
          <SideDialog open={drawerOpen} onOpenChange={setDrawerOpen} title="Post details">
            <TopToolbarFilters activeCount={0} onClearAll={vi.fn()} fields={[statusField]} />
          </SideDialog>
        </I18nProvider>
      );
    }

    render(<Fixture />);
    expect(screen.getByRole("dialog", { name: "Post details" })).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    const choices = await screen.findByText("Status choices");
    fireEvent.keyDown(choices, { key: "Escape" });
    await waitFor(() => expect(screen.queryByText("Status choices")).toBeNull());
    expect(screen.getByRole("dialog", { name: "Post details" })).toBeVisible();
  });
});
