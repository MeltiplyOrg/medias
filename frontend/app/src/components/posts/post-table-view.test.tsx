// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { useLayoutEffect } from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { I18nProvider, useI18n } from "@/lib/i18n";
import { contractSuccessBody } from "@/test/contract-fixtures";
import type { Post } from "@/types";
import { PostTableView, type PostTableViewProps } from "./post-table-view";
import type { PostRow } from "./types";

afterEach(cleanup);

let loadingAxeViolations: axe.Result[] = [];

beforeAll(async () => {
  const view = render(
    <I18nProvider>
      <PostTableView {...tableProps()} />
    </I18nProvider>,
  );
  const table = view.container.querySelector("table");
  if (!table) throw new Error("loading table did not render");
  const result = await axe.run(table, { rules: { "color-contrast": { enabled: false } } });
  loadingAxeViolations = result.violations;
  view.unmount();
});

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
    sortKey: "date-desc",
    brandProfiles: [],
    groupBy: "status",
    hiddenColumns: new Set(),
    onSortChange: vi.fn(),
    onViewDetails: vi.fn(),
    canCreate: true,
    onCreatePost: vi.fn(),
    selectedIds: new Set(),
    onToggleSelection: vi.fn(),
    onSetSelection: vi.fn(),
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
    expect(loadingAxeViolations).toEqual([]);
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
        <PostTableView
          {...tableProps()}
          canCreate={false}
          groupBy="none"
          isLoading={false}
          posts={rows}
        />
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

describe("PostTableView analytics", () => {
  it("formats metric cells in the active language", async () => {
    render(
      <I18nProvider>
        <InGerman>
          <PostTableView
            posts={[row]}
            isLoading={false}
            footer={null}
            sortKey="date-desc"
            brandProfiles={[]}
            groupBy="none"
            hiddenColumns={new Set()}
            onSortChange={vi.fn()}
            onViewDetails={vi.fn()}
            canCreate={false}
            onCreatePost={vi.fn()}
            selectedIds={new Set()}
            onToggleSelection={vi.fn()}
            onSetSelection={vi.fn()}
          />
        </InGerman>
      </I18nProvider>,
    );
    expect(await screen.findByText("1.234")).toBeInTheDocument();
  });
});
