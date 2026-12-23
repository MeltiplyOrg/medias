import React, { useEffect, useRef, useState } from "react";
import { Alert } from "@medias/ui/alert";
import { copyText } from "@medias/ui/copy-text";
import { Button } from "@medias/ui/button";
import { Input } from "@medias/ui/input";
import {
  CenterDialog,
  CenterDialogBody,
  CenterDialogContent,
  CenterDialogDescription,
  CenterDialogHeader,
  CenterDialogTitle,
  CenterDialogTrigger,
} from "@medias/ui/center-dialog";
import type { components } from "@medias/contracts/schema";
import { issueApiKey } from "@/lib/api";
import { runQueryEffect } from "@/lib/effect/runtime";
import { ApiError } from "@/lib/api-error";
import { useI18n } from "@/lib/i18n";
import { PasswordField } from "./password-field";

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
  const label = usePermissionLabel();
  return (
    <form className="space-y-3 text-sm" onSubmit={onSubmit}>
      <label className="block">
        {t("Name")}
        <Input name="name" required maxLength={100} disabled={busy} />
      </label>
      <label className="block">
        {t("Lifetime in days (1–365)")}
        <Input
          name="days"
          type="number"
          defaultValue="90"
          min={1}
          max={365}
          required
          disabled={busy}
        />
      </label>
      <fieldset disabled={busy} className="grid gap-1 sm:grid-cols-2">
        <legend className="font-medium">{t("Permissions")}</legend>
        {permissions.map((p) => (
          <label key={p} className="flex min-h-9 items-center gap-2">
            <Input
              className="size-4 shrink-0"
              type="checkbox"
              name="permission"
              value={p}
              defaultChecked={p.endsWith(":read")}
            />
            {label(p)}
          </label>
        ))}
      </fieldset>
      <PasswordField
        id="key-password"
        autoComplete="current-password"
        disabled={busy}
        label={t("Current password")}
        required
        value={password}
        onChange={onPasswordChange}
      />
      <Button type="submit" disabled={busy}>
        {t("Create API key")}
      </Button>
    </form>
  );
}

function CreatedKeySecret({
  onCopy,
  onDone,
  secret,
}: {
  onCopy: () => void;
  onDone: () => void;
  secret: string;
}) {
  const { t } = useI18n();
  const copyButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    copyButton.current?.focus();
  }, [secret]);
  return (
    <div className="space-y-3">
      <code className="block break-all select-all text-sm" dir="ltr">
        {secret}
      </code>
      <div className="flex flex-wrap gap-2">
        <Button ref={copyButton} type="button" onClick={onCopy}>
          {t("Copy")}
        </Button>
        <Button type="button" variant="outline" onClick={onDone}>
          {t("Done")}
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
  permissions: ApiKeyPermission[];
  workspaceId: string | null;
  refresh: () => void;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
}) {
  const { t } = useI18n();
  const state = useCreateKeyState({ permissions, refresh, workspaceId });
  useEffect(() => {
    onDepartureGuardChange?.(state.guardDeparture);
    return () => onDepartureGuardChange?.(false);
  }, [state.guardDeparture, onDepartureGuardChange]);
  return (
    <CenterDialog open={state.open} onOpenChange={state.change}>
      <CenterDialogTrigger asChild>
        <Button ref={triggerRef} type="button">
          {t("Create API key")}
        </Button>
      </CenterDialogTrigger>
      <CenterDialogContent closeLabel={t("Close")}>
        <CenterDialogHeader>
          <CenterDialogTitle>{t("Create API key")}</CenterDialogTitle>
          <CenterDialogDescription>
            {state.secret
              ? t("Copy this key now. You cannot view it again.")
              : t("Only grant the permissions your automation needs.")}
          </CenterDialogDescription>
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
              permissions={permissions}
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
