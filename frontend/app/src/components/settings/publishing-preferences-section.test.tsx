// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { ApiError } from "@/lib/api";
import { clearSettingsDrafts } from "@/lib/settings-drafts";
import { PublishingPreferencesSection } from "./publishing-preferences-section";

const state = vi.hoisted(() => {
  const mutable = {
    preferences: null as PublishingPreferencesFixture | null,
    refetchCalls: 0,
    toast: vi.fn(),
    update: vi.fn(),
    updateError: null as Error | null,
  };
  return Object.assign(mutable, {
    refetch: async () => {
      mutable.refetchCalls += 1;
    },
  });
});

vi.mock("@/hooks/use-session-scope", () => ({
  useSessionScope: () => ({ isSignedIn: true, workspaceId: "workspace-1" }),
}));

vi.mock("@/lib/queries", () => ({
  useCurrentUser: () => ({
    data: { active_organization: { id: "workspace-1" }, id: "user-1" },
  }),
  usePublishingPreferences: () => ({
    data: state.preferences,
    error: null,
    isPending: false,
    refetch: state.refetch,
  }),
  useUpdatePublishingPreferences: () => ({ mutateAsync: state.update }),
}));

vi.mock("@meltiply/ui/toast", () => ({ toast: state.toast }));

vi.mock("@/components/posts/queue-timezone-picker", () => ({
  QueueTimezonePicker: () => <div>Timezone picker</div>,
}));

type PublishingPreferencesFixture = ReturnType<typeof preferences>;

function preferences() {
  return {
    email_available: true,
    notifications: {
      channels: { email: { enabled: true, recipients: ["ops@meltiply.local"] } },
      events: { channel_disconnected: false, publication_failed: true },
    },
    signature_templates: [],
    timezone: null,
    updated_at: "2026-01-01T00:00:00.000Z",
  };
}

beforeEach(() => {
  clearSettingsDrafts();
  state.preferences = preferences();
  state.refetchCalls = 0;
  state.updateError = null;
  state.toast.mockReset();
  state.update
    .mockReset()
    .mockImplementation(() =>
      state.updateError ? Promise.reject(state.updateError) : Promise.resolve(preferences()),
    );
});

afterEach(() => {
  cleanup();
  clearSettingsDrafts();
});

describe("publishing preferences recipients", () => {
  it("adds and removes email recipients before saving the whole document", async () => {
    render(<PublishingPreferencesSection />);

    expect(screen.getByLabelText("Recipient 1")).toHaveValue("ops@meltiply.local");

    fireEvent.click(screen.getByRole("button", { name: "Add recipient" }));
    fireEvent.change(screen.getByLabelText("Recipient 2"), {
      target: { value: "alpha@meltiply.local" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Remove recipient 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Save preferences" }));

    await waitFor(() => expect(state.update).toHaveBeenCalledTimes(1));
    expect(state.update.mock.calls[0]?.[0].expectedUpdatedAt).toBe("2026-01-01T00:00:00.000Z");
    expect(state.update.mock.calls[0]?.[0].input.notifications.channels.email).toEqual({
      enabled: true,
      recipients: ["alpha@meltiply.local"],
    });
  });

  it("refuses to save an enabled email channel without a recipient", async () => {
    state.preferences = {
      ...preferences(),
      notifications: {
        channels: { email: { enabled: true, recipients: [] } },
        events: { channel_disconnected: false, publication_failed: true },
      },
    };
    render(<PublishingPreferencesSection />);

    expect(screen.getByRole("button", { name: "Save preferences" })).toBeDisabled();
    fireEvent.click(screen.getByRole("switch", { name: "Publication failed" }));
    fireEvent.click(screen.getByRole("button", { name: "Save preferences" }));

    expect(state.update).not.toHaveBeenCalled();
    expect(state.toast).toHaveBeenCalledWith(
      "Add at least one recipient before enabling email.",
      expect.objectContaining({ variant: "error" }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
  });

  it("warns when notification events are on without a ready delivery channel", () => {
    state.preferences = {
      ...preferences(),
      notifications: {
        channels: { email: { enabled: false, recipients: [] } },
        events: { channel_disconnected: false, publication_failed: true },
      },
    };
    render(<PublishingPreferencesSection />);

    expect(
      screen.getByText(/Notification events are on, but no delivery channel is ready/),
    ).toBeInTheDocument();
  });

  it("saves unrelated edits when a disabled email channel has malformed hidden recipients", async () => {
    state.preferences = {
      ...preferences(),
      notifications: {
        channels: { email: { enabled: false, recipients: ["", "not-an-address"] } },
        events: { channel_disconnected: false, publication_failed: true },
      },
    };
    render(<PublishingPreferencesSection />);

    fireEvent.click(screen.getByRole("switch", { name: "Publication failed" }));
    fireEvent.click(screen.getByRole("button", { name: "Save preferences" }));

    await waitFor(() => expect(state.update).toHaveBeenCalledTimes(1));
    expect(state.update.mock.calls[0]?.[0].input.notifications.channels.email).toEqual({
      enabled: false,
      recipients: ["not-an-address"],
    });
  });

  it("preserves an unsaved publishing draft across remounts", () => {
    const first = render(<PublishingPreferencesSection />);

    fireEvent.change(screen.getByLabelText("Recipient 1"), {
      target: { value: "draft@meltiply.local" },
    });
    first.unmount();

    const second = render(<PublishingPreferencesSection />);
    expect(screen.getByLabelText("Recipient 1")).toHaveValue("draft@meltiply.local");
    expect(screen.getByRole("button", { name: "Reset" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    second.unmount();
  });

  it("anchors recipient validation errors to the invalid email field", () => {
    render(<PublishingPreferencesSection />);

    const recipient = screen.getByLabelText("Recipient 1");
    fireEvent.change(recipient, { target: { value: "bad" } });
    fireEvent.click(screen.getByRole("button", { name: "Save preferences" }));

    expect(recipient).toHaveFocus();
    expect(recipient).toHaveAttribute("aria-invalid", "true");
    expect(recipient).toHaveAttribute("aria-describedby", "email-recipient-0-error");
    expect(screen.getByText("Use valid email recipients.")).toBeInTheDocument();
    expect(state.update).not.toHaveBeenCalled();

    fireEvent.change(recipient, { target: { value: "ops@example.com" } });
    expect(screen.queryByText("Use valid email recipients.")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
  });

  it("anchors signature validation errors to the invalid fields", () => {
    render(<PublishingPreferencesSection />);

    fireEvent.click(screen.getByRole("button", { name: "Add signature" }));
    fireEvent.click(screen.getByRole("button", { name: "Save preferences" }));

    const name = screen.getByLabelText("Template name");
    expect(name).toHaveFocus();
    expect(name).toHaveAttribute("aria-invalid", "true");
    expect(name).toHaveAttribute("aria-describedby", expect.stringContaining("-error"));
    expect(
      screen.getByText("Signature template names must be between 1 and 80 characters."),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("alert").length).toBeGreaterThan(0);
    expect(state.update).not.toHaveBeenCalled();

    fireEvent.change(name, { target: { value: "Main" } });
    expect(
      screen.queryByText("Signature template names must be between 1 and 80 characters."),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText("Signature template bodies must be between 1 and 1000 characters."),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Signature text"), { target: { value: "Thanks" } });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
  });

  it("preserves edits behind a conflict notice and reloads the latest version", async () => {
    state.updateError = new ApiError(new Response(null, { status: 409 }), {
      error: {
        code: "version_conflict",
        details: [],
        message:
          "Publishing preferences changed in another session. Reload the latest version before saving.",
        request_id: "req-conflict",
        retryable: false,
      },
    });
    render(<PublishingPreferencesSection />);

    const recipient = screen.getByLabelText("Recipient 1");
    fireEvent.change(recipient, { target: { value: "stale@meltiply.local" } });
    fireEvent.click(screen.getByRole("button", { name: "Save preferences" }));

    expect(
      await screen.findByText(/Publishing preferences changed in another session/),
    ).toBeInTheDocument();
    expect(recipient).toHaveValue("stale@meltiply.local");
    expect(await screen.findByRole("button", { name: "Save preferences" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Reload latest" }));

    expect(state.refetchCalls).toBe(1);
    expect(screen.getByLabelText("Recipient 1")).toHaveValue("ops@meltiply.local");
  });
});
