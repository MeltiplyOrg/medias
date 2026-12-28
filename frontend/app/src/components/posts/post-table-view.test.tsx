// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { useLayoutEffect } from "react";
import { cleanup, render, screen, fireEvent, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { I18nProvider, useI18n } from "@/lib/i18n";
import { contractSuccessBody } from "@/test/contract-fixtures";
import type { Post } from "@/types";
import { PostTableView, type PostTableViewProps } from "./post-table-view";
import { postTableLayout } from "./post-table-layout";
import { installElementWidth } from "@/test/ui-sdk-setup";
import type { PostRow } from "./types";

afterEach(cleanup);

function InGerman({ children }: { children: React.ReactNode }) {
  const { language, setLanguage } = useI18n();
  useLayoutEffect(() => setLanguage("de"), [setLanguage]);
  return language === "de" ? children : null;
}

const basePost = contractSuccessBody<Post>("getPost");
const row: PostRow = {
  id: basePost.id,
  date: "2026-10-23T12:00:00Z",
  status: "published",
  brandProfileId: basePost.brand_profile_id,
  post: {
    ...basePost,
    status: "active",
    analytics: {
      likes: 0,
      comments: 0,
      shares: 0,
      saves: null,
      clicks: null,
      views: 1234,
      impressions: null,
      reach: null,
    },
  },
  channels: [
    {
      id: "channel",
      postId: basePost.id,
      publishDate: "2026-10-23T12:00:00Z",
      status: "published",
      caption: "",
      attachments: [],
    },
  ],
};

function tableProps(): PostTableViewProps {
  return {
    posts: [],
    isLoading: true,
    footer: null,
    emptyState: null,
    sortKey: "date-desc",
    brandProfiles: [],
    groupBy: "status",
    hiddenColumns: new Set(),
    onSortChange: vi.fn(),
    onViewDetails: vi.fn(),
    selectedIds: new Set(),
    onToggleSelection: vi.fn(),
    onSetSelection: vi.fn(),
    canMutate: true,
  };
}

describe("PostTableView loading", () => {
  it("announces loading once and keeps the sample rows out of the accessibility tree", () => {
    render(
      <I18nProvider>
        <PostTableView {...tableProps()} />
      </I18nProvider>,
    );

    expect(screen.getByRole("status")).toHaveTextContent("Loading posts…");
    expect(screen.getByRole("button", { name: "Sort by Publish date" })).toBeInTheDocument();
    const table = screen.getByRole("table", { name: "Posts table" });
    expect(within(table).getAllByRole("row")).toHaveLength(1);
    expect(screen.getAllByRole("row")).toHaveLength(1);
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
  });

  it("offers sorting on every data column of the header row", () => {
    const props = tableProps();
    render(
      <I18nProvider>
        <PostTableView {...props} />
      </I18nProvider>,
    );
    const headers = screen.getAllByRole("columnheader").slice(1);

    for (const header of headers) expect(header).toHaveAttribute("aria-sort");
    fireEvent.click(screen.getByRole("button", { name: "Sort by Views" }));
    expect(props.onSortChange).toHaveBeenLastCalledWith("views-desc");
    fireEvent.click(screen.getByRole("button", { name: "Sort by Publish date" }));
    expect(props.onSortChange).toHaveBeenLastCalledWith("date-asc");
  });

  // Separate from the role queries: together they exceed the default timeout on a loaded runner.
  it("has no accessibility violations while loading", async () => {
    const { container } = render(
      <I18nProvider>
        <PostTableView {...tableProps()} />
      </I18nProvider>,
    );
    // The sample rows are identical, and axe in jsdom slows down with every extra one.
    for (const extra of Array.from(container.querySelectorAll("[data-post-row]")).slice(2))
      extra.remove();
    expect(container.querySelectorAll("[data-post-row]")).toHaveLength(2);
    const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(result.violations).toEqual([]);
  });

  it("leaves no selection control or unnamed column heading for a read-only member", async () => {
    const { container } = render(
      <I18nProvider>
        <PostTableView
          {...tableProps()}
          groupBy="none"
          isLoading={false}
          posts={[row]}
          canMutate={false}
        />
      </I18nProvider>,
    );
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(result.violations).toEqual([]);
  });

  it("draws the sample with the visible columns and drops it once Posts load", () => {
    const props = tableProps();
    const view = render(
      <I18nProvider>
        <PostTableView {...props} hiddenColumns={new Set(["status"])} />
      </I18nProvider>,
    );
    const skeleton = view.container.querySelector("[data-measured-skeleton]");
    const columns = view.container.querySelector("table")?.querySelectorAll("col").length;
    expect(skeleton?.querySelectorAll("col")).toHaveLength(columns ?? 0);
    expect(skeleton?.querySelectorAll("[data-post-row]").length).toBeGreaterThan(0);

    view.rerender(
      <I18nProvider>
        <PostTableView {...props} isLoading={false} posts={[row]} />
      </I18nProvider>,
    );
    expect(view.container.querySelector("[data-measured-skeleton]")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
    expect(view.container.querySelectorAll("[data-post-row]")).toHaveLength(1);
  });

  it("progressively renders a dense first page without changing the final row set", async () => {
    const rows = Array.from({ length: 30 }, (_, index) => ({
      ...row,
      id: `${basePost.id}-${index}`,
    }));
    const view = render(
      <I18nProvider>
        <PostTableView {...tableProps()} groupBy="none" isLoading={false} posts={rows} />
      </I18nProvider>,
    );

    expect(view.container.querySelectorAll("[data-post-row]")).toHaveLength(12);
    expect(view.container.querySelectorAll("[data-post-placeholder-row]")).toHaveLength(18);
    await vi.waitFor(() =>
      expect(view.container.querySelectorAll("[data-post-row]")).toHaveLength(30),
    );
    expect(view.container.querySelectorAll("[data-post-placeholder-row]")).toHaveLength(0);
  });
});

describe("PostTableView create card", () => {
  function renderTable(onCreate?: () => void) {
    render(
      <I18nProvider>
        <PostTableView {...tableProps()} isLoading={false} posts={[row]} onCreate={onCreate} />
      </I18nProvider>,
    );
  }

  it("ends the list with a card that starts a new post", () => {
    const onCreate = vi.fn();
    renderTable(onCreate);

    fireEvent.click(screen.getByRole("button", { name: "Create new post" }));

    expect(onCreate).toHaveBeenCalledOnce();
  });

  it("offers no card to someone who cannot write", () => {
    renderTable();

    expect(screen.queryByRole("button", { name: "Create new post" })).toBeNull();
  });
});

describe("PostTableView analytics", () => {
  it("formats metric cells in the active language", async () => {
    render(
      <I18nProvider>
        <InGerman>
          <PostTableView
            posts={[row]}
            isLoading={false}
            footer={null}
            emptyState={null}
            sortKey="date-desc"
            brandProfiles={[]}
            groupBy="none"
            hiddenColumns={new Set()}
            onSortChange={vi.fn()}
            onViewDetails={vi.fn()}
            selectedIds={new Set()}
            onToggleSelection={vi.fn()}
            onSetSelection={vi.fn()}
            canMutate
          />
        </InGerman>
      </I18nProvider>,
    );
    expect(await screen.findByText("1.234")).toBeInTheDocument();
    expect(screen.getByText("23. Okt.")).toBeInTheDocument();
    const localTime = new Intl.DateTimeFormat("de", { hour: "2-digit", minute: "2-digit" });
    expect(screen.getByText(localTime.format(new Date(row.date)))).toBeInTheDocument();
  });
});

describe("PostTableView on a narrow screen", () => {
  it.each([
    [0, "full"],
    [1561, "full"],
    [1028, "compact"],
    [390, "stacked"],
  ])("lays out %i px as %s", (width, layout) => {
    expect(postTableLayout(width)).toBe(layout);
  });

  it("keeps every column's value in the row instead of scrolling sideways", () => {
    const restoreWidth = installElementWidth(390);
    const view = render(
      <I18nProvider>
        <PostTableView {...tableProps()} groupBy="none" isLoading={false} posts={[row]} />
      </I18nProvider>,
    );
    expect(view.container.querySelectorAll("col")).toHaveLength(2);
    const [, line] = screen.getAllByRole("row");
    for (const name of ["Likes", "Comments", "Shares", "Views", "Impressions", "Reach"])
      expect(within(line).getByText(name)).toBeInTheDocument();
    expect(line).toHaveTextContent("1,234");
    expect(screen.getByRole("button", { name: "Sort by Publish date" })).toBeInTheDocument();
    restoreWidth();
  });
});
