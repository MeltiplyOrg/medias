// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { I18nProvider } from "@/lib/i18n";
import type { ActivityLogEntry, ActivityLogTraceResponse } from "@/types";
import { TraceWaterfall } from "./trace-waterfall";

const PROFILE_ID = "123e4567-e89b-42d3-a456-426614174000";
const TRACE_ID = "9a3f6c2e8b1d4f7aa5c0e2d9b7f43160";

function span(
  overrides: Partial<ActivityLogEntry> & { id: string; occurred_at: string },
): ActivityLogEntry {
  return {
    trace_id: TRACE_ID,
    request_id: null,
    span_id: overrides.id,
    parent_span_id: null,
    category: "publishing",
    action: "distribution.publish",
    status: "succeeded",
    source: "automation",
    service: "provider",
    http_method: null,
    http_status: null,
    route: null,
    platform: "tiktok",
    brand_profile: { id: PROFILE_ID, name: "Acme", color: "#1d4ed8" },
    channel: {
      id: "223e4567-e89b-42d3-a456-426614174000",
      display_name: "Acme Studio",
      username: "acmestudio",
      platform: "tiktok",
    },
    api_key: null,
    actor: null,
    post_id: null,
    distribution_id: null,
    asset_id: null,
    duration_ms: 100,
    attempt: 1,
    error_code: null,
    error_message: null,
    retryable: null,
    summary: null,
    details: {},
    trace_span_count: 4,
    ...overrides,
  };
}

const failedTikTokTrace: ActivityLogTraceResponse = {
  trace_id: TRACE_ID,
  started_at: "2026-01-02T10:00:00.000Z",
  finished_at: "2026-01-02T10:00:02.365Z",
  total_duration_ms: 2_365,
  span_count: 4,
  status: "failed",
  truncated: false,
  spans: [
    span({
      id: "span-api",
      occurred_at: "2026-01-02T10:00:00.000Z",
      category: "api_request",
      action: "posts.schedule",
      status: "succeeded",
      service: "api",
      http_method: "POST",
      http_status: 202,
      route: "/api/v1/posts/{post_id}/schedule",
      duration_ms: 120,
      summary: "Scheduled launch clip",
    }),
    span({
      id: "span-automation",
      occurred_at: "2026-01-02T10:00:00.150Z",
      category: "publishing",
      action: "distribution.publish",
      status: "succeeded",
      service: "automation",
      duration_ms: 280,
      attempt: 1,
      summary: "Automation picked up the distribution",
    }),
    span({
      id: "span-provider",
      occurred_at: "2026-01-02T10:00:00.450Z",
      category: "publishing",
      action: "provider.publish",
      status: "failed",
      service: "provider",
      duration_ms: 1_840,
      attempt: 2,
      error_code: "provider_upload_timeout",
      error_message: "TikTok rejected the upload: processing timed out.",
      retryable: true,
      summary: "TikTok rejected the video upload",
    }),
    span({
      id: "span-notification",
      occurred_at: "2026-01-02T10:00:02.310Z",
      category: "notification",
      action: "notification.failed_publish",
      status: "succeeded",
      service: "workflow",
      duration_ms: 55,
      summary: "Sent a failure alert",
    }),
  ],
};

function renderTrace(
  trace: ActivityLogTraceResponse,
  initialSpanId: string | null = "span-provider",
) {
  return render(
    <I18nProvider>
      <TraceWaterfall trace={trace} initialSpanId={initialSpanId} />
    </I18nProvider>,
  );
}

afterEach(cleanup);

describe("TraceWaterfall", () => {
  it("renders the trace summary, ordered spans, attempt number, and selected span details", () => {
    renderTrace(failedTikTokTrace);

    expect(screen.getByRole("heading", { name: /Trace 9a3f6c2e8b1d/ })).toBeInTheDocument();
    expect(screen.getAllByText("Failed").length).toBeGreaterThan(0);
    expect(screen.getByText("4 spans")).toBeInTheDocument();
    expect(screen.getByText("2.4s")).toBeInTheDocument();

    const list = screen.getByRole("list", { name: "Trace waterfall" });
    const rows = within(list).getAllByRole("listitem");
    expect(rows).toHaveLength(4);
    const provider = within(rows[2]).getByRole("button");
    expect(provider).toHaveAttribute(
      "aria-label",
      "provider.publish, Provider, Failed, 1.8s, Attempt 2",
    );
    expect(provider).toHaveAttribute("aria-pressed", "true");
    expect(provider).toHaveAttribute("data-selected", "true");
    expect(within(rows[2]).getByText("Attempt 2")).toBeInTheDocument();

    const inspector = screen.getByRole("region", { name: "Selected span" });
    expect(inspector).toHaveTextContent("provider.publish");
    expect(inspector).toHaveTextContent("1.8s");
    expect(inspector).toHaveTextContent("provider_upload_timeout");
    expect(inspector).toHaveTextContent("TikTok rejected the upload: processing timed out.");
    expect(within(inspector).getByText("2")).toBeInTheDocument();
  });

  it("aligns span bars from trace start and highlights a clicked sibling span", () => {
    renderTrace(failedTikTokTrace);
    const list = screen.getByRole("list", { name: "Trace waterfall" });
    const rows = within(list).getAllByRole("listitem");
    const [apiRow, automationRow, providerRow] = rows;
    if (!apiRow || !automationRow || !providerRow) throw new Error("missing trace rows");
    const apiButton = within(apiRow).getByRole("button");
    const automationButton = within(automationRow).getByRole("button");
    const providerButton = within(providerRow).getByRole("button");

    const providerBarElement = providerButton.querySelector<HTMLElement>("[data-span-bar]");
    if (!providerBarElement) throw new Error("missing provider bar");
    expect(Number.parseFloat(providerBarElement.style.getPropertyValue("--span-left"))).toBeCloseTo(
      (450 / 2365) * 100,
      2,
    );
    expect(
      Number.parseFloat(providerBarElement.style.getPropertyValue("--span-width")),
    ).toBeCloseTo(Math.min(100 - (450 / 2365) * 100, (1840 / 2365) * 100), 2);
    expect(providerBarElement).toHaveClass("bg-red");

    fireEvent.click(apiButton);
    expect(apiButton).toHaveAttribute("aria-pressed", "true");
    expect(providerButton).toHaveAttribute("aria-pressed", "false");
    const apiBar = apiButton.querySelector<HTMLElement>("[data-span-bar]");
    if (!apiBar) throw new Error("missing api bar");
    expect(Number.parseFloat(apiBar.style.getPropertyValue("--span-left"))).toBeCloseTo(0, 2);
    expect(apiBar).toHaveClass("bg-green");
    expect(screen.getByRole("region", { name: "Selected span" })).toHaveTextContent(
      "POST /api/v1/posts/{post_id}/schedule",
    );

    fireEvent.click(automationButton);
    expect(automationButton).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("region", { name: "Selected span" })).toHaveTextContent(
      "distribution.publish",
    );
    expect(screen.getByRole("region", { name: "Selected span" })).toHaveTextContent("Automation");
  });

  it("defaults to the first span and supports keyboard activation", () => {
    renderTrace(failedTikTokTrace, null);
    const list = screen.getByRole("list", { name: "Trace waterfall" });
    const first = within(within(list).getAllByRole("listitem")[0] ?? document.body).getByRole(
      "button",
    );
    expect(first).toHaveAttribute("aria-pressed", "true");
    const second = within(within(list).getAllByRole("listitem")[1] ?? document.body).getByRole(
      "button",
    );
    second.focus();
    fireEvent.click(second);
    expect(second).toHaveAttribute("aria-pressed", "true");
  });

  it("shows truncation notice and an empty-trace message", () => {
    renderTrace({ ...failedTikTokTrace, truncated: true });
    expect(screen.getByText("Showing the first 4 spans of this trace.")).toBeInTheDocument();
    cleanup();

    renderTrace({ ...failedTikTokTrace, spans: [], span_count: 0, status: "succeeded" });
    expect(screen.getByText("No spans were returned for this trace.")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Selected span" })).not.toBeInTheDocument();
  });
});
