import type { PublishingPreferencesUpdate } from "@/types";

export interface SettingsDraftScope {
  principalId: string | null;
  workspaceId: string | null;
}

export interface PublishingPreferenceDraft {
  baseUpdatedAt: string;
  value: PublishingPreferencesUpdate;
}

const publishingPreferenceDrafts = new Map<string, PublishingPreferenceDraft>();
const workspaceNameDrafts = new Map<string, string>();
let warningActive = false;

export function settingsDraftKey(scope: SettingsDraftScope): string | null {
  if (!scope.principalId || !scope.workspaceId) return null;
  return JSON.stringify([scope.principalId, scope.workspaceId]);
}

function warnBeforeUnload(event: BeforeUnloadEvent) {
  event.preventDefault();
  event.returnValue = "";
}

function syncUnsavedDraftWarning() {
  if (typeof window === "undefined") return;
  const shouldWarn = publishingPreferenceDrafts.size > 0 || workspaceNameDrafts.size > 0;
  if (shouldWarn && !warningActive) {
    window.addEventListener("beforeunload", warnBeforeUnload);
    warningActive = true;
  } else if (!shouldWarn && warningActive) {
    window.removeEventListener("beforeunload", warnBeforeUnload);
    warningActive = false;
  }
}

export function readPublishingPreferenceDraft(
  key: string | null,
): PublishingPreferenceDraft | null {
  return key === null ? null : (publishingPreferenceDrafts.get(key) ?? null);
}

export function savePublishingPreferenceDraft(
  key: string | null,
  draft: PublishingPreferenceDraft,
): void {
  if (key === null) return;
  publishingPreferenceDrafts.set(key, draft);
  syncUnsavedDraftWarning();
}

export function clearPublishingPreferenceDraft(key: string | null): void {
  if (key === null) return;
  publishingPreferenceDrafts.delete(key);
  syncUnsavedDraftWarning();
}

export function readWorkspaceNameDraft(key: string | null): string | null {
  return key === null ? null : (workspaceNameDrafts.get(key) ?? null);
}

export function saveWorkspaceNameDraft(key: string | null, draft: string): void {
  if (key === null) return;
  workspaceNameDrafts.set(key, draft);
  syncUnsavedDraftWarning();
}

export function clearWorkspaceNameDraft(key: string | null): void {
  if (key === null) return;
  workspaceNameDrafts.delete(key);
  syncUnsavedDraftWarning();
}

export function clearSettingsDrafts(): void {
  publishingPreferenceDrafts.clear();
  workspaceNameDrafts.clear();
  syncUnsavedDraftWarning();
}
