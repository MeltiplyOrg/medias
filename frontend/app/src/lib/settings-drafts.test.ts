// @vitest-environment jsdom

import { afterEach, describe, expect, it } from "vite-plus/test";

import {
  clearSettingsDrafts,
  readPublishingPreferenceDraft,
  readWorkspaceNameDraft,
  savePublishingPreferenceDraft,
  saveWorkspaceNameDraft,
  settingsDraftKey,
} from "./settings-drafts";

function beforeUnload() {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event;
}

function publishingDraft(recipient: string) {
  return {
    baseUpdatedAt: "2026-01-01T00:00:00.000Z",
    value: {
      notifications: {
        channels: { email: { enabled: true, recipients: [recipient] } },
        events: { channel_disconnected: false, publication_failed: true },
      },
      signature_templates: [],
      timezone: null,
    },
  };
}

afterEach(() => clearSettingsDrafts());

describe("settings drafts", () => {
  it("scopes drafts by principal and workspace without an anonymous fallback", () => {
    const alphaKey = settingsDraftKey({ principalId: "user-alpha", workspaceId: "workspace-1" });
    const betaKey = settingsDraftKey({ principalId: "user-beta", workspaceId: "workspace-1" });
    const otherWorkspaceKey = settingsDraftKey({
      principalId: "user-alpha",
      workspaceId: "workspace-2",
    });

    expect(settingsDraftKey({ principalId: null, workspaceId: "workspace-1" })).toBeNull();
    expect(settingsDraftKey({ principalId: "user-alpha", workspaceId: null })).toBeNull();

    savePublishingPreferenceDraft(alphaKey, publishingDraft("private@example.com"));
    saveWorkspaceNameDraft(alphaKey, "Private rename");

    expect(readPublishingPreferenceDraft(alphaKey)?.value.notifications.channels.email).toEqual({
      enabled: true,
      recipients: ["private@example.com"],
    });
    expect(readPublishingPreferenceDraft(betaKey)).toBeNull();
    expect(readPublishingPreferenceDraft(otherWorkspaceKey)).toBeNull();
    expect(readWorkspaceNameDraft(betaKey)).toBeNull();
    expect(readWorkspaceNameDraft(otherWorkspaceKey)).toBeNull();
  });

  it("keeps reload protection active without a mounted editor until the draft is cleared", () => {
    const key = settingsDraftKey({ principalId: "user-alpha", workspaceId: "workspace-1" });

    expect(beforeUnload().defaultPrevented).toBe(false);
    saveWorkspaceNameDraft(key, "Unsaved workspace");
    expect(beforeUnload().defaultPrevented).toBe(true);

    clearSettingsDrafts();
    expect(beforeUnload().defaultPrevented).toBe(false);
  });
});
