// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw/http";
import { setupServer } from "msw/node";
import type { ReactNode } from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vite-plus/test";
import { writeCookieConsent } from "@meltiply/ui/cookie-consent";

import { AppAuthProvider } from "@/components/auth/auth-provider";
import { OnboardingWizard } from "@/components/onboarding/onboarding-wizard";
import { WorkspaceProvider } from "@/context/workspace.context";
import { I18nProvider } from "@/lib/i18n";
import { TestMemoryRouter } from "@/test/router";
import type { ReportingPolicy } from "@/types";

import { ReportingDisclosure } from "./reporting-disclosure";
import { ReportingSettings } from "./reporting-settings";

const category = {
  decision_at: "2026-02-01T12:00:00.000Z",
  effective: true,
  interval_started_at: "2026-02-01T12:00:00.000Z",
  reason: "enabled",
  requested: true,
} as const;

function policy(overrides: Partial<ReportingPolicy> = {}): ReportingPolicy {
  return {
    categories: { diagnostics: category, usage: category },
    destination_configured: true,
    disclosure_version: 1,
    installation_reporting_id: "7a571a7c-38e7-4d4c-9685-f5ea7de54b28",
    operator_forced_off: false,
    owner_can_change: true,
    ...overrides,
  };
}

function categoryChoice(enabled: boolean) {
  return {
    ...category,
    effective: enabled,
    reason: enabled ? ("enabled" as const) : ("not_requested" as const),
    requested: enabled,
  };
}

const state = {
  policy: undefined as ReportingPolicy | undefined,
  updates: [] as { diagnostics: boolean; usage: boolean }[],
};

const server = setupServer(
  http.all("http://localhost:8787/api/*", async ({ request }) => {
    const path = new URL(request.url).pathname;
    if (path.endsWith("/auth/get-session"))
      return HttpResponse.json({
        session: {
          expiresAt: "2099-07-18T16:00:00Z",
          id: "session-1",
          impersonatedBy: null,
          userId: "user-1",
        },
        user: { email: "owner@example.com", id: "user-1" },
      });
    if (path === "/api/v1/installation/reporting") {
      if (request.method === "PUT") {
        const input = (await request.json()) as { diagnostics: boolean; usage: boolean };
        state.updates.push(input);
        state.policy = policy({
          categories: {
            diagnostics: categoryChoice(input.diagnostics),
            usage: categoryChoice(input.usage),
          },
        });
      }
      return HttpResponse.json(state.policy ?? policy());
    }
    if (path === "/api/v1/installation/reporting/feedback")
      return HttpResponse.json({
        delivery_status: "not_shared",
        discovery_source: null,
        shared: false,
        submitted_at: null,
      });
    if (path.endsWith("/users/me"))
      return HttpResponse.json({
        active_organization: {
          id: "workspace-1",
          name: "Shared Studio",
          role: "admin",
          slug: "shared",
        },
        avatar_url: null,
        created_at: "2026-01-01T00:00:00.000Z",
        display_name: "Owner",
        email: "owner@example.com",
        id: "user-1",
        is_installation_owner: true,
        updated_at: "2026-01-01T00:00:00.000Z",
      });
    if (path.endsWith("/brand-profiles")) return HttpResponse.json({ profiles: [] });
    if (path.endsWith("/platforms")) return HttpResponse.json({ accounts: [] });
    if (path.endsWith("/workspaces"))
      return HttpResponse.json({
        workspaces: [
          {
            created_at: "2026-01-01T00:00:00.000Z",
            id: "workspace-1",
            is_personal: false,
            name: "Shared Studio",
            role: "admin",
            slug: "shared",
            updated_at: "2026-01-02T00:00:00.000Z",
          },
        ],
      });
    return HttpResponse.json({});
  }),
  http.post("/__frontend-telemetry", () => new HttpResponse(null, { status: 204 })),
);

beforeAll(() => {
  server.listen({ onUnhandledFrame: "error" });
});

afterAll(() => {
  server.close();
});

beforeEach(() => {
  state.policy = undefined;
  state.updates = [];
});

afterEach(() => {
  cleanup();
  server.resetHandlers();
  localStorage.clear();
  document.cookie = "meltiply-consent=; Path=/; Max-Age=0";
});

function renderDisclosure(value: ReportingPolicy) {
  return render(
    <I18nProvider>
      <ReportingDisclosure policy={value} />
    </I18nProvider>,
  );
}

function renderWithProviders(children: ReactNode) {
  writeCookieConsent({ functional: true });
  localStorage.setItem("meltiply.selected-workspace.user-1", "workspace-1");
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <AppAuthProvider>
        <WorkspaceProvider>
          <I18nProvider>{children}</I18nProvider>
        </WorkspaceProvider>
      </AppAuthProvider>
    </QueryClientProvider>,
  );
}

function renderReportingSettings() {
  return renderWithProviders(<ReportingSettings />);
}

function renderOnboardingWizard() {
  return renderWithProviders(
    <TestMemoryRouter>
      <OnboardingWizard
        progress={{
          completed_at: null,
          status: "in_progress",
          step: "improvement",
          workspace_name: "Shared Studio",
          workspace_named: true,
        }}
      />
    </TestMemoryRouter>,
  );
}

describe("reporting disclosure", () => {
  it("does not name PostHog when no reporting destination is configured", () => {
    renderDisclosure(policy({ destination_configured: false, installation_reporting_id: null }));

    expect(screen.queryByText(/Reports go to PostHog Cloud/)).not.toBeInTheDocument();
    expect(
      screen.getByText(/This deployment has no reporting destination configured/),
    ).toBeInTheDocument();
  });

  it("names the configured reporting destination", () => {
    renderDisclosure(policy());

    expect(screen.getByText(/Reports go to PostHog Cloud/)).toBeInTheDocument();
  });

  it("explains the installation identifier lifecycle", () => {
    renderDisclosure(policy());

    expect(screen.getByText(/Installation reporting identifier:/)).toBeInTheDocument();
    expect(
      screen.getByText(
        /created only when reporting can send, is visible only to the Installation Owner, and is kept if reporting is later turned off/,
      ),
    ).toBeInTheDocument();
  });

  it("keeps saved choices and disclosed effective state consistent across a reload", async () => {
    const off = categoryChoice(false);
    state.policy = policy({ categories: { diagnostics: off, usage: off } });
    renderReportingSettings();

    await screen.findByText(/You are the Installation Owner/);
    fireEvent.click(await screen.findByRole("switch", { name: "Usage statistics" }));
    fireEvent.click(screen.getByRole("button", { name: "Save reporting choices" }));
    await waitFor(() => expect(state.updates).toEqual([{ diagnostics: false, usage: true }]));

    cleanup();
    renderReportingSettings();
    await screen.findByText(/You are the Installation Owner/);
    await waitFor(() =>
      expect(screen.getByRole("switch", { name: "Usage statistics" })).toBeChecked(),
    );
    expect(screen.getByRole("switch", { name: "Diagnostic reports" })).not.toBeChecked();
    expect(
      screen.getAllByText(
        "Daily totals only: connected Channels by platform, successful Posts and Distributions, and the latest stored views, reactions, comments, and shares.",
      ),
    ).toHaveLength(2);
  });

  it("uses identical category payload descriptions in onboarding and its disclosure", async () => {
    state.policy = policy();
    renderOnboardingWizard();

    expect(
      await screen.findAllByText(
        "Daily totals only: connected Channels by platform, successful Posts and Distributions, and the latest stored views, reactions, comments, and shares.",
      ),
    ).toHaveLength(2);
    expect(
      screen.getAllByText(
        "Unexpected application failures with the operation category, app version, and sanitized release locations. Expected Provider conditions — expired authorization, rate limits, quotas, timeouts, and unconfirmed outcomes — are reported separately with their class, so they never mix with application defects. No message text, content, name, or identifier is included.",
      ),
    ).toHaveLength(2);
  });

  it("uses destination-aware feedback copy in onboarding", async () => {
    state.policy = policy({ destination_configured: false, installation_reporting_id: null });
    renderOnboardingWizard();

    expect(
      await screen.findByText(
        /because no reporting destination is configured, Share feedback saves only your selected answer on this installation/,
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/Share feedback sends only your selected answer to PostHog Cloud/),
    ).not.toBeInTheDocument();
    cleanup();

    state.policy = policy();
    renderOnboardingWizard();
    expect(
      await screen.findByText(/Share feedback sends only your selected answer to PostHog Cloud/),
    ).toBeInTheDocument();
  });

  it("uses identical category payload descriptions in the toggles and disclosure", async () => {
    state.policy = policy();
    renderReportingSettings();

    expect(
      await screen.findAllByText(
        "Daily totals only: connected Channels by platform, successful Posts and Distributions, and the latest stored views, reactions, comments, and shares.",
      ),
    ).toHaveLength(2);
    expect(
      screen.getAllByText(
        "Unexpected application failures with the operation category, app version, and sanitized release locations. Expected Provider conditions — expired authorization, rate limits, quotas, timeouts, and unconfirmed outcomes — are reported separately with their class, so they never mix with application defects. No message text, content, name, or identifier is included.",
      ),
    ).toHaveLength(2);
  });
});
