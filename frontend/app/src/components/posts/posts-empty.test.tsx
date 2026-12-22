// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LayoutGrid } from "lucide-react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { I18nProvider } from "@/lib/i18n";

import { PostsEmpty } from "./posts-empty";

afterEach(cleanup);

function renderEmpty(filtered: boolean, onClearFilters = vi.fn()) {
  render(
    <I18nProvider>
      <PostsEmpty icon={LayoutGrid} filtered={filtered} onClearFilters={onClearFilters} />
    </I18nProvider>,
  );
  return onClearFilters;
}

describe("posts empty state", () => {
  it("does not blame filters when none are set", () => {
    renderEmpty(false);

    expect(screen.getByText("No posts yet")).toBeInTheDocument();
    expect(screen.queryByText("No posts match filters")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("offers to clear the filters that hide every post", () => {
    const onClearFilters = renderEmpty(true);

    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));

    expect(onClearFilters).toHaveBeenCalledOnce();
  });
});
