// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { I18nProvider } from "@/lib/i18n";
import { installIntersectionObserver } from "@/test/ui-sdk-setup";
import { LoadMore, Pager } from "./pager";

let list: ReturnType<typeof installIntersectionObserver>;

beforeEach(() => {
  list = installIntersectionObserver();
});

afterEach(() => {
  cleanup();
  list.restore();
});

function scrollEnd(reached: boolean) {
  act(() => list.scrolledIntoView(reached));
}

function renderPager(onNext = vi.fn()) {
  render(
    <I18nProvider>
      <Pager
        label="Posts"
        page={2}
        hasPrevious
        hasNext
        busy={false}
        onPrevious={vi.fn()}
        onNext={onNext}
      />
    </I18nProvider>,
  );
  return onNext;
}

describe("list paging", () => {
  it("offers the page arrows only once the end of the list is in view", () => {
    const onNext = renderPager();
    expect(screen.queryByRole("button")).toBeNull();

    scrollEnd(true);
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(onNext).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Previous page" })).toBeEnabled();

    scrollEnd(false);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("keeps saying which page is shown without drawing it", () => {
    renderPager();
    expect(screen.getByText("Page 2")).toHaveClass("sr-only");
  });

  it("offers more rows the same way", () => {
    const onLoadMore = vi.fn();
    render(
      <I18nProvider>
        <LoadMore loading={false} onLoadMore={onLoadMore} />
      </I18nProvider>,
    );

    scrollEnd(true);
    fireEvent.click(screen.getByRole("button", { name: "Load more" }));

    expect(onLoadMore).toHaveBeenCalledOnce();
  });
});
