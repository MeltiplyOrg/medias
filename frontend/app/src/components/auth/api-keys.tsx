import { useEffect, useRef, useState } from "react";
import { Button } from "@medias/ui/button";
import { MeasuredSkeleton } from "@medias/ui/measured-skeleton";
import { Empty, EmptyTitle } from "@medias/ui/empty";
import type { operations } from "@medias/contracts/schema";
import { IslandConfirm } from "@/components/layout/island-confirm";
import { useLatchedValue } from "@medias/ui/use-latched-value";
import { Ban } from "lucide-react";
import { listApiKeys, revokeApiKey } from "@/lib/api";
import { runQueryEffect } from "@/lib/effect/runtime";
import { useI18n } from "@/lib/i18n";
import { ApiKeysTable, type KeyInfo } from "./api-keys-table";
import { CreateKey } from "./create-api-key";

type Page = operations["listApiKeys"]["responses"][200]["content"]["application/json"];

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
  const shown = useLatchedValue(target);
  return (
    <IslandConfirm
      open={!!target}
      icon={Ban}
      title={t("Revoke key")}
      description={shown && `${shown.name} · ${shown.id}`}
      cancelLabel={t("Cancel")}
      confirmLabel={t("Revoke key")}
      busy={busy}
      onCancel={() => onOpenChange(false)}
      onConfirm={onConfirm}
      onClosed={onCloseComplete}
    >
      {revokeFailed && (
        <p role="alert" className="text-center text-sm">
          {t("Could not revoke key. Try again.")}
        </p>
      )}
    </IslandConfirm>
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
      {page.items.length === 0 ? (
        <Empty>
          <EmptyTitle>{t("No API keys yet.")}</EmptyTitle>
        </Empty>
      ) : (
        <ApiKeysTable items={page.items} onRevoke={onRevoke} />
      )}
      {(offset > 0 || page.has_more) && (
        <div className="flex justify-center gap-2 pt-4">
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

function ApiKeysSample() {
  return (
    <div className="space-y-1.5 px-4 pt-4 sm:px-6">
      {Array.from({ length: 4 }, (_, index) => (
        <span key={index} className="block h-14 rounded-control bg-muted" />
      ))}
    </div>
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
    <section aria-label={t("API keys")}>
      <CreateKey
        navigationBlocked={navigationBlocked}
        onDepartureGuardChange={onDepartureGuardChange}
        permissions={failed ? undefined : page?.grantable_permissions}
        workspaceId={workspaceId}
        refresh={refresh}
        triggerRef={triggerRef}
      />
      {failed ? (
        <Empty>
          <Button ref={triggerRef} type="button" variant="outline" onClick={() => refresh(offset)}>
            {t("Try again")}
          </Button>
        </Empty>
      ) : !page ? (
        <MeasuredSkeleton label={t("Loading keys…")} sample={<ApiKeysSample />} />
      ) : (
        <ApiKeyListBody
          offset={offset}
          page={page}
          refresh={refresh}
          onRevoke={revocation.request}
        />
      )}
      <RevokeApiKeyDialog {...revocation.dialog} />
    </section>
  );
}
