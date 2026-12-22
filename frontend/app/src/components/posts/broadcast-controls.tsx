import { useEffect, useRef, useState } from "react";
import { Square } from "lucide-react";
import { Button } from "@medias/ui/button";
import { Input } from "@medias/ui/input";
import { copyText } from "@medias/ui/copy-text";
import { toast } from "@medias/ui/toast";
import { useSessionScope } from "@/hooks/use-session-scope";
import { useBroadcastControls } from "@/lib/queries";
import { IslandConfirm } from "@/components/layout/island-confirm";
import type { BroadcastInfo } from "@/lib/api";
import { useI18n } from "@/lib/i18n";

export function BroadcastControls({ distributionId }: { distributionId: string }) {
  const { t } = useI18n();
  const controls = useBroadcastControls(useSessionScope());
  const [info, setInfo] = useState<BroadcastInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);

  async function reveal() {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError(null);
    try {
      const result = await controls.read(distributionId, controller.signal);
      if (!controller.signal.aborted) setInfo(result);
    } catch {
      if (!controller.signal.aborted)
        setError(
          t("Could not retrieve broadcast details. Reconnect the Channel or refresh the Post."),
        );
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  async function end() {
    setError(null);
    try {
      await controls.end.mutateAsync(distributionId);
      pending.current?.abort();
      setInfo(null);
      setConfirmEnd(false);
      toast(t("Broadcast ended"), { description: t("Confirmed"), variant: "success" });
    } catch {
      setError(
        t(
          "The end request could not be confirmed. Refresh the broadcast state before trying again.",
        ),
      );
    }
  }

  return (
    <section className="flex flex-col gap-3 rounded-control border border-line p-3">
      <h4 className="text-xs font-semibold text-ink">{t("Live broadcast")}</h4>
      <p className="text-xs text-ink-3">
        {t(
          "Use these credentials in your external encoder. Treat the stream URL and key as secrets; anyone holding them can broadcast to this Channel.",
        )}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" disabled={busy} onClick={() => void reveal()}>
          {busy
            ? t("Loading…")
            : info
              ? t("Refresh broadcast state")
              : t("Show encoder credentials")}
        </Button>
        {(info || busy) && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              pending.current?.abort();
              setInfo(null);
              setBusy(false);
            }}
          >
            {t("Hide credentials")}
          </Button>
        )}
      </div>
      {info && (
        <>
          <p className="text-xs text-ink-2">
            {
              {
                ready: t("Ready for encoder"),
                testing: t("Testing stream"),
                live: t("Streaming live"),
                ended: t("Broadcast ended"),
              }[info.state]
            }
          </p>
          {(["ingestUrl", "streamKey"] as const).map(
            (field) =>
              info[field] && (
                <label key={field} className="flex min-w-0 flex-col gap-1 text-xs text-ink-3">
                  {field === "ingestUrl" ? t("RTMPS ingest URL") : t("Stream key")}
                  <div className="flex min-w-0 gap-2">
                    <Input type="password" readOnly autoComplete="off" value={info[field]} />
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        void copyText(info[field] ?? "").catch(() =>
                          setError(
                            t(
                              "Clipboard access was denied. Select and copy the credential manually.",
                            ),
                          ),
                        );
                      }}
                    >
                      {t("Copy")}
                    </Button>
                  </div>
                </label>
              ),
          )}
        </>
      )}
      {info?.state !== "ended" && (
        <Button
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => setConfirmEnd(true)}
        >
          {t("End broadcast")}
        </Button>
      )}
      {error && (
        <p role="alert" className="text-xs text-red">
          {error}
        </p>
      )}
      <IslandConfirm
        open={confirmEnd}
        icon={Square}
        title={t("End this broadcast?")}
        description={t(
          "This stops the current live broadcast. Your encoder cannot restart the ended broadcast with the same credentials.",
        )}
        cancelLabel={t("Keep streaming")}
        confirmLabel={controls.end.isPending ? t("Ending…") : t("End broadcast")}
        busy={controls.end.isPending}
        onCancel={() => setConfirmEnd(false)}
        onConfirm={() => void end()}
      />
    </section>
  );
}
