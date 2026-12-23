// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { I18nProvider } from "@/lib/i18n";
import { TestMemoryRouter } from "@/test/router";
import { redirectToQueueCalendar } from "@/lib/redirects";
import { validUuid } from "@/lib/queues-search";
import { QueuePathNotFound } from "./_authenticated.queues_.$queueId";

afterEach(cleanup);

function isRedirectTarget(cause: unknown): cause is { status: number; headers: Headers } {
  return (
    typeof cause === "object" &&
    cause !== null &&
    "status" in cause &&
    typeof cause.status === "number" &&
    "headers" in cause &&
    cause.headers instanceof Headers
  );
}

function captureQueueRedirect(queueId: string) {
  try {
    redirectToQueueCalendar(queueId);
  } catch (cause) {
    return isRedirectTarget(cause) ? cause : null;
  }
  return null;
}

describe("queue path links", () => {
  it("redirects a UUID path to the addressable calendar query", () => {
    const id = "123e4567-e89b-42d3-a456-426614174000";
    const target = captureQueueRedirect(id);

    expect(target?.status).toBe(307);
    expect(target?.headers.get("Location")).toBe(`/queues?queue_id=${id}`);
  });

  it.each(["unknown", "not-a-queue", "123e4567"])(
    "leaves the malformed path %s to the explanation",
    (path) => {
      expect(validUuid(path)).toBe(false);
    },
  );

  it("explains malformed queue paths instead of falling back silently", () => {
    render(
      <TestMemoryRouter>
        <I18nProvider>
          <QueuePathNotFound />
        </I18nProvider>
      </TestMemoryRouter>,
    );

    expect(screen.getByRole("heading", { name: "Queue link not recognized" })).toBeInTheDocument();
    expect(screen.getByText("Queue link not recognized")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Queues" })).toHaveAttribute("href", "/queues");
  });
});
