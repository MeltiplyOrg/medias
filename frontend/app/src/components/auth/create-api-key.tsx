import React, { useEffect, useRef, useState } from "react";
import { Alert } from "@medias/ui/alert";
import { copyText } from "@medias/ui/copy-text";
import { Button } from "@medias/ui/button";
import { Input } from "@medias/ui/input";
import { CreateSlot } from "@medias/ui/create-slot";
import {
  CenterDialog,
  CenterDialogBody,
  CenterDialogContent,
  CenterDialogDescription,
  CenterDialogHeader,
  CenterDialogTitle,
} from "@medias/ui/center-dialog";
import { Check, Copy, KeyRound } from "lucide-react";
import type { components } from "@medias/contracts/schema";
import { IslandAction, PageIsland } from "@/components/layout/page-island";
import { issueApiKey } from "@/lib/api";
import { runQueryEffect } from "@/lib/effect/runtime";
import { ApiError } from "@/lib/api-error";
import { useI18n } from "@/lib/i18n";
import { PasswordField } from "./password-field";
import { SegmentedControl } from "@medias/ui/segmented-control";

export type ApiKeyPermission = components["schemas"]["ApiKeyPermission"];

export function usePermissionLabel() {
  const { t } = useI18n();
  const labels: Record<ApiKeyPermission, string> = {
    "content:read": t("Read content"),
    "content:write": t("Edit content"),
    "content:delete-published": t("Delete published posts"),
    "channel:manage": t("Manage channels"),
    "channel:read": t("Read channels"),
    "brand-profile:manage": t("Manage profiles and queues"),
    "brand-profile:read": t("Read profiles"),
    "audit:read": t("Read audit log"),
    "logs:read": t("Read activity logs"),
    "preferences:manage": t("Manage publishing preferences"),
    "member:read": t("Read members"),
    "member:invite": t("Invite members"),
    "member:manage": t("Manage members"),
    "member:assign-viewer": t("Assign Viewer"),
    "member:assign-editor": t("Assign Editor"),
    "workspace:rename": t("Rename workspace"),
  };
  return (permission: ApiKeyPermission) => labels[permission];
}

const PERMISSION_GROUPS = [
  { id: "content", permissions: ["content:read", "content:write", "content:delete-published"] },
  { id: "channels", permissions: ["channel:read", "channel:manage"] },
  { id: "profiles", permissions: ["brand-profile:read", "brand-profile:manage"] },
  {
    id: "members",
    permissions: [
      "member:read",
      "member:invite",
      "member:manage",
      "member:assign-viewer",
      "member:assign-editor",
    ],
  },
  { id: "workspace", permissions: ["workspace:rename", "preferences:manage"] },
  { id: "activity", permissions: ["logs:read", "audit:read"] },
] as const satisfies readonly { id: string; permissions: readonly ApiKeyPermission[] }[];

const LIFETIMES = ["30", "90", "180", "365"] as const;
type Lifetime = (typeof LIFETIMES)[number];

function PermissionFields({
  busy,
  permissions,
}: {
  busy: boolean;
  permissions: ApiKeyPermission[];
}) {
  const { t } = useI18n();
  const label = usePermissionLabel();
  const groupLabels = {
    content: t("Content"),
    channels: t("Channels"),
    profiles: t("Brand Profiles"),
    members: t("Members"),
    workspace: t("Workspace"),
    activity: t("Activity"),
  };
  const grantable = new Set(permissions);
  return (
    <fieldset disabled={busy}>
      <legend className="pb-1 font-medium text-ink">{t("Permissions")}</legend>
      <div className="divide-y divide-line-soft">
        {PERMISSION_GROUPS.map((group) => {
          const shown = group.permissions.filter((permission) => grantable.has(permission));
          if (shown.length === 0) return null;
          return (
            <div key={group.id} className="grid gap-x-3 py-2 sm:grid-cols-[7rem_minmax(0,1fr)]">
              <span className="flex min-h-9 items-center text-xs text-ink-3">
                {groupLabels[group.id]}
              </span>
              <div className="flex flex-wrap gap-x-4">
                {shown.map((permission) => (
                  <label
                    key={permission}
                    className="flex min-h-9 items-center gap-2 pointer-coarse:min-h-11"
                  >
                    <Input
                      className="size-4 shrink-0"
                      type="checkbox"
                      name="permission"
                      value={permission}
                      defaultChecked={permission.endsWith(":read")}
                    />
                    {label(permission)}
                  </label>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}

function CreateKeyForm({
  busy,
  onPasswordChange,
  onSubmit,
  password,
  permissions,
}: {
  busy: boolean;
  onPasswordChange: (value: string) => void;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
  password: string;
  permissions: ApiKeyPermission[];
}) {
  const { t } = useI18n();
  const [days, setDays] = useState<Lifetime>("90");
  return (
    <form className="space-y-4 text-sm" onSubmit={onSubmit}>
      <label className="block space-y-1.5 font-medium text-ink">
        <span>{t("Name")}</span>
        <Input name="name" required maxLength={100} disabled={busy} />
      </label>
      <div className="space-y-1.5">
        <p className="font-medium text-ink">{t("Expires after")}</p>
        <Input type="hidden" name="days" value={days} />
        <SegmentedControl<Lifetime>
          fill
          options={LIFETIMES}
          value={days}
          onChange={setDays}
          label={t("Expires after")}
          renderOption={(option) =>
            option === "365" ? t("1 year") : t("{count} days", { count: Number(option) })
          }
        />
      </div>
      <PermissionFields busy={busy} permissions={permissions} />
      <PasswordField
        id="key-password"
        autoComplete="current-password"
        disabled={busy}
        label={t("Current password")}
        required
        value={password}
        onChange={onPasswordChange}
      />
      <Button type="submit" className="w-full" disabled={busy}>
        {t("Create API key")}
      </Button>
    </form>
  );
}

function CreatedKeySecret({
  copied,
  onCopy,
  onDone,
  secret,
}: {
  copied: boolean;
  onCopy: () => void;
  onDone: () => void;
  secret: string;
}) {
  const { t } = useI18n();
  const copyButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    copyButton.current?.focus();
  }, [secret]);
  const Icon = copied ? Check : Copy;
  return (
    <div className="space-y-4">
      <code
        className="block break-all rounded-control bg-inset p-3 font-mono text-xs select-all"
        dir="ltr"
      >
        {secret}
      </code>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onDone}>
          {t("Done")}
        </Button>
        <Button ref={copyButton} type="button" onClick={onCopy}>
          <Icon className="size-4" aria-hidden="true" />
          {t("Copy")}
        </Button>
      </div>
    </div>
  );
}

function apiErrorMessage(error: ApiError, t: ReturnType<typeof useI18n>["t"]) {
  if (error.code === "api_key_limit") return t("20 active keys. Revoke a key first.");
  if (error.code === "reauthentication_failed") return t("Incorrect password.");
  if (error.status === 422 && error.message) return error.message;
  return t("Could not create key. Check permissions and try later.");
}

function parseIssuePayload(
  form: HTMLFormElement,
  permissions: ApiKeyPermission[],
  password: string,
) {
  const data = new FormData(form);
  const selected = data.getAll("permission");
  const grants = permissions.filter((p) => selected.includes(p));
  if (!grants.length) return null;
  return {
    name: String(data.get("name")),
    current_password: password,
    permissions: grants,
    expires_at: new Date(Date.now() + Number(data.get("days")) * 86400000).toISOString(),
  };
}

function useCreateKeyState({
  permissions,
  refresh,
  workspaceId,
}: {
  permissions: ApiKeyPermission[];
  refresh: () => void;
  workspaceId: string | null;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [secret, setSecret] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [uncertain, setUncertain] = useState(false);
  useEffect(() => {
    const clear = () => {
      setOpen(false);
      setSecret("");
      setPassword("");
    };
    window.addEventListener("pagehide", clear);
    return () => window.removeEventListener("pagehide", clear);
  }, []);
  function change(next: boolean) {
    if (busy) return;
    setOpen(next);
    setMessage("");
    setPassword("");
    setSecret("");
    setUncertain(false);
    if (!next && (secret || uncertain)) refresh();
  }
  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const payload = parseIssuePayload(event.currentTarget, permissions, password);
    if (!payload) return setMessage(t("Select at least one permission."));
    setBusy(true);
    setMessage("");
    try {
      const result = await runQueryEffect(issueApiKey(workspaceId, payload));
      setSecret(result.secret);
    } catch (error) {
      if (error instanceof ApiError && error.status < 500) {
        setMessage(apiErrorMessage(error, t));
      } else {
        setUncertain(true);
        setMessage(t("Check the list and revoke any new key before trying again."));
      }
    } finally {
      setPassword("");
      setBusy(false);
    }
  }
  async function copy() {
    try {
      await copyText(secret);
      setMessage(t("Key copied."));
    } catch {
      setMessage(t("Could not copy"));
    }
  }
  const guardDeparture = busy || secret !== "" || uncertain;
  return {
    open,
    busy,
    secret,
    password,
    message,
    uncertain,
    guardDeparture,
    setPassword,
    change,
    create,
    copy,
  };
}

export function CreateKey({
  navigationBlocked,
  onDepartureGuardChange,
  permissions,
  workspaceId,
  refresh,
  triggerRef,
}: {
  navigationBlocked?: boolean;
  onDepartureGuardChange?: (blocked: boolean) => void;
  permissions: ApiKeyPermission[] | undefined;
  workspaceId: string | null;
  refresh: () => void;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
}) {
  const { t } = useI18n();
  const state = useCreateKeyState({ permissions: permissions ?? [], refresh, workspaceId });
  useEffect(() => {
    onDepartureGuardChange?.(state.guardDeparture);
    return () => onDepartureGuardChange?.(false);
  }, [state.guardDeparture, onDepartureGuardChange]);
  return (
    <CenterDialog open={state.open} onOpenChange={state.change}>
      <PageIsland>
        <IslandAction
          ref={triggerRef}
          icon={KeyRound}
          label={t("Create API key")}
          disabled={!permissions}
          onClick={() => state.change(true)}
        />
      </PageIsland>
      {permissions && (
        <div className="px-4 pt-3 sm:px-6">
          <CreateSlot label={t("Create new API key")} onClick={() => state.change(true)} />
        </div>
      )}
      <CenterDialogContent closeLabel={t("Close")}>
        <CenterDialogHeader>
          <CenterDialogTitle>{t("Create API key")}</CenterDialogTitle>
          {state.secret && (
            <CenterDialogDescription>
              {t("Copy this key now. You cannot view it again.")}
            </CenterDialogDescription>
          )}
        </CenterDialogHeader>
        {navigationBlocked && state.guardDeparture && (
          <Alert variant="warning" role="status">
            {t("Finish or cancel the current security action before leaving this section.")}
          </Alert>
        )}
        <CenterDialogBody>
          {state.secret ? (
            <CreatedKeySecret
              secret={state.secret}
              copied={state.message === t("Key copied.")}
              onCopy={() => void state.copy()}
              onDone={() => state.change(false)}
            />
          ) : state.uncertain ? (
            <Button type="button" onClick={() => state.change(false)}>
              {t("Done")}
            </Button>
          ) : (
            <CreateKeyForm
              busy={state.busy}
              onPasswordChange={state.setPassword}
              onSubmit={(event) => void state.create(event)}
              password={state.password}
              permissions={permissions ?? []}
            />
          )}
        </CenterDialogBody>
        <p role="status" className="text-sm">
          {state.message}
        </p>
      </CenterDialogContent>
    </CenterDialog>
  );
}
