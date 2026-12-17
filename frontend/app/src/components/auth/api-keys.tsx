import React, { useEffect, useRef, useState } from "react";
import { Button } from "@medias/ui/button";
import { MeasuredSkeleton } from "@medias/ui/measured-skeleton";
import {
  CenterAlertDialog,
  CenterAlertDialogAction,
  CenterAlertDialogCancel,
  CenterAlertDialogContent,
  CenterAlertDialogDescription,
  CenterAlertDialogFooter,
  CenterAlertDialogHeader,
  CenterAlertDialogTitle,
} from "@medias/ui/center-alert-dialog";
import type { components, operations } from "@medias/contracts/schema";
import { listApiKeys, revokeApiKey } from "@/lib/api";
import { runQueryEffect } from "@/lib/effect/runtime";
import { useI18n } from "@/lib/i18n";
import { CreateKey, usePermissionLabel } from "./create-api-key";

type KeyInfo = components["schemas"]["ApiKeyMetadata"];
type Page = operations["listApiKeys"]["responses"][200]["content"]["application/json"];

function ApiKeyItem({ item, onRevoke }: { item: KeyInfo; onRevoke: (key: KeyInfo) => void }) {
  const { t, language } = useI18n();
  const label = usePermissionLabel();
  const state = { active: t("Active"), expired: t("Expired"), revoked: t("Revoked") };
  return (
    <article className="space-y-1 border-t border-line py-3 wrap-anywhere">
      <h4 className="font-medium">
        {item.name} · {state[item.state]}
      </h4>
      <code>{item.id}</code>
      <p>
        {t("Created")} {new Date(item.created_at).toLocaleString(language)} ·{" "}
        {t("Expires {date}", { date: new Date(item.expires_at).toLocaleString(language) })}
      </p>
      <p>
        {t("Permissions")}: {item.permissions.map(label).join(", ")}
      </p>
      {item.state === "active" && (
        <>
          <p>
            {t("Effective permissions")}: {item.effective_permissions.map(label).join(", ") || "—"}
          </p>
          <Button type="button" variant="outline" onClick={() => onRevoke(item)}>
            {t("Revoke key")}
          </Button>
        </>
      )}
    </article>
  );
}

function RevokeApiKeyDialog({
  busy,
  onCloseComplete,
  onConfirm,
  onOpenChange,
  revokeFailed,
  target,
}: {
  busy: boolean;
  onCloseComplete: () => void;
  onConfirm: () => void;
  onOpenChange: (open: boolean) => void;
  revokeFailed: boolean;
  target: KeyInfo | undefined;
}) {
  const { t } = useI18n();
  return (
    <CenterAlertDialog
      open={!!target}
      onOpenChange={onOpenChange}
      onOpenChangeComplete={(open) => {
        if (!open) onCloseComplete();
      }}
    >
      <CenterAlertDialogContent>
        <CenterAlertDialogHeader>
          <CenterAlertDialogTitle>{t("Revoke key")}</CenterAlertDialogTitle>
          <CenterAlertDialogDescription>
            {target?.name} · {target?.id}
          </CenterAlertDialogDescription>
        </CenterAlertDialogHeader>
        {revokeFailed && <p role="alert">{t("Could not revoke key. Try again.")}</p>}
        <CenterAlertDialogFooter>
          <CenterAlertDialogCancel disabled={busy}>{t("Cancel")}</CenterAlertDialogCancel>
          <CenterAlertDialogAction
            disabled={busy}
            onClick={(event) => {
              event.preventDefault();
              onConfirm();
            }}
          >
            {t("Revoke key")}
          </CenterAlertDialogAction>
        </CenterAlertDialogFooter>
      </CenterAlertDialogContent>
    </CenterAlertDialog>
  );
}

function useApiKeyList(workspaceId: string | null) {
  const [page, setPage] = useState<Page>();
  const [offset, setOffset] = useState(0);
  const [version, setVersion] = useState(0);
  const [failed, setFailed] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  useEffect(() => {
    if (!restoreFocus.current || (!page && !failed)) return;
    restoreFocus.current = false;
    if (document.activeElement === document.body) triggerRef.current?.focus();
  }, [page, failed]);
  function refresh(start = 0) {
    restoreFocus.current = true;
    setPage(undefined);
    setFailed(false);
    setOffset(start);
    setVersion((v) => v + 1);
  }
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const data = await runQueryEffect(listApiKeys(workspaceId, offset), {
          signal: controller.signal,
        });
        if (!controller.signal.aborted) setPage(data);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    void load();
    return () => controller.abort();
  }, [workspaceId, offset, version]);
  return { page, offset, failed, triggerRef, refresh };
}

function ApiKeyListBody({
  navigationBlocked,
  offset,
  onDepartureGuardChange,
  onRevoke,
  page,
  refresh,
  triggerRef,
  workspaceId,
}: {
  navigationBlocked?: boolean;
  offset: number;
  onDepartureGuardChange?: (blocked: boolean) => void;
  onRevoke: (key: KeyInfo) => void;
  page: Page;
  refresh: (start?: number) => void;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
  workspaceId: string | null;
}) {
  const { t } = useI18n();
  return (
    <>
      <CreateKey
        navigationBlocked={navigationBlocked}
        onDepartureGuardChange={onDepartureGuardChange}
        permissions={page.grantable_permissions}
        workspaceId={workspaceId}
        refresh={refresh}
        triggerRef={triggerRef}
      />
      {!page.items.length && <p>{t("No API keys yet.")}</p>}
      {page.items.map((item) => (
        <ApiKeyItem key={item.id} item={item} onRevoke={onRevoke} />
      ))}
      <div className="flex gap-2">
        {offset > 0 && (
          <Button type="button" onClick={() => refresh(offset - 20)}>
            {t("Previous")}
          </Button>
        )}
        {page.has_more && (
          <Button type="button" onClick={() => refresh(offset + 20)}>
            {t("Next")}
          </Button>
        )}
      </div>
    </>
  );
}

export function ApiKeys({
  navigationBlocked,
  onDepartureGuardChange,
  workspaceId,
}: {
  navigationBlocked?: boolean;
  onDepartureGuardChange?: (blocked: boolean) => void;
  workspaceId: string | null;
}) {
  const { t } = useI18n();
  const { page, offset, failed, triggerRef, refresh } = useApiKeyList(workspaceId);
  const [target, setTarget] = useState<KeyInfo>();
  const [busy, setBusy] = useState(false);
  const [revokeFailed, setRevokeFailed] = useState(false);
  const revokeRefreshOffset = useRef<number | undefined>(undefined);
  async function revoke() {
    if (!target) return;
    setBusy(true);
    try {
      await runQueryEffect(revokeApiKey(workspaceId, target.id));
      revokeRefreshOffset.current = offset;
      setTarget(undefined);
    } catch {
      setRevokeFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-3 border-t border-line pt-4 text-sm" aria-label={t("API keys")}>
      <h3 className="font-medium text-ink">{t("API keys")}</h3>
      {failed ? (
        <Button ref={triggerRef} type="button" onClick={() => refresh(offset)}>
          {t("Try again")}
        </Button>
      ) : !page ? (
        <MeasuredSkeleton
          label={t("Loading keys…")}
          sample={
            <div className="space-y-3">
              <Button type="button" disabled>
                {t("Create API key")}
              </Button>
              <p>{t("No API keys yet.")}</p>
            </div>
          }
        />
      ) : (
        <ApiKeyListBody
          navigationBlocked={navigationBlocked}
          offset={offset}
          onDepartureGuardChange={onDepartureGuardChange}
          page={page}
          refresh={refresh}
          triggerRef={triggerRef}
          workspaceId={workspaceId}
          onRevoke={(key) => {
            setTarget(key);
            setRevokeFailed(false);
          }}
        />
      )}
      <RevokeApiKeyDialog
        busy={busy}
        target={target}
        revokeFailed={revokeFailed}
        onOpenChange={(open) => {
          if (!open && !busy) setTarget(undefined);
        }}
        onCloseComplete={() => {
          if (revokeRefreshOffset.current === undefined) return;
          const start = revokeRefreshOffset.current;
          revokeRefreshOffset.current = undefined;
          refresh(start);
        }}
        onConfirm={() => void revoke()}
      />
    </section>
  );
}
