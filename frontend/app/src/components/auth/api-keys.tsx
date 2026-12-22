import { useEffect, useRef, useState } from "react";
import { Button } from "@medias/ui/button";
import { MeasuredSkeleton } from "@medias/ui/measured-skeleton";
import { SectionCard, SettingList } from "@medias/ui/section-card";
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
  const effective = new Set(item.effective_permissions);
  return (
    <article className="space-y-1 py-3 text-xs text-ink-2 wrap-anywhere first:pt-0 last:pb-0">
      <h3 className="text-sm font-medium text-ink">
        {item.name} · {state[item.state]}
      </h3>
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
          {item.permissions.some((permission) => !effective.has(permission)) && (
            <p>
              {t("Effective permissions")}:{" "}
              {item.effective_permissions.map(label).join(", ") || "—"}
            </p>
          )}
          <Button type="button" variant="outline" size="sm" onClick={() => onRevoke(item)}>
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
  offset,
  onRevoke,
  page,
  refresh,
}: {
  offset: number;
  onRevoke: (key: KeyInfo) => void;
  page: Page;
  refresh: (start?: number) => void;
}) {
  const { t } = useI18n();
  return (
    <>
      {!page.items.length && <p className="text-sm text-ink-3">{t("No API keys yet.")}</p>}
      {page.items.length > 0 && (
        <SettingList>
          {page.items.map((item) => (
            <ApiKeyItem key={item.id} item={item} onRevoke={onRevoke} />
          ))}
        </SettingList>
      )}
      {(offset > 0 || page.has_more) && (
        <div className="flex justify-end gap-2">
          {offset > 0 && (
            <Button type="button" variant="outline" size="sm" onClick={() => refresh(offset - 20)}>
              {t("Previous")}
            </Button>
          )}
          {page.has_more && (
            <Button type="button" variant="outline" size="sm" onClick={() => refresh(offset + 20)}>
              {t("Next")}
            </Button>
          )}
        </div>
      )}
    </>
  );
}

function useApiKeyRevocation(
  workspaceId: string | null,
  offset: number,
  refresh: (start: number) => void,
) {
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
  return {
    request: (key: KeyInfo) => {
      setTarget(key);
      setRevokeFailed(false);
    },
    dialog: {
      busy,
      target,
      revokeFailed,
      onOpenChange: (open: boolean) => {
        if (!open && !busy) setTarget(undefined);
      },
      onCloseComplete: () => {
        if (revokeRefreshOffset.current === undefined) return;
        const start = revokeRefreshOffset.current;
        revokeRefreshOffset.current = undefined;
        refresh(start);
      },
      onConfirm: () => void revoke(),
    },
  };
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
  const revocation = useApiKeyRevocation(workspaceId, offset, refresh);
  return (
    <SectionCard
      aria-label={t("API keys")}
      title={t("API keys")}
      actions={
        !failed &&
        page && (
          <CreateKey
            navigationBlocked={navigationBlocked}
            onDepartureGuardChange={onDepartureGuardChange}
            permissions={page.grantable_permissions}
            workspaceId={workspaceId}
            refresh={refresh}
            triggerRef={triggerRef}
          />
        )
      }
    >
      {failed ? (
        <Button ref={triggerRef} type="button" onClick={() => refresh(offset)}>
          {t("Try again")}
        </Button>
      ) : !page ? (
        <MeasuredSkeleton
          label={t("Loading keys…")}
          sample={<p className="text-sm text-ink-3">{t("No API keys yet.")}</p>}
        />
      ) : (
        <ApiKeyListBody
          offset={offset}
          page={page}
          refresh={refresh}
          onRevoke={revocation.request}
        />
      )}
      <RevokeApiKeyDialog {...revocation.dialog} />
    </SectionCard>
  );
}
