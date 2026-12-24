import { useState } from "react";
import { ExternalLink, RotateCw, Trash2 } from "lucide-react";
import { Button } from "@medias/ui/button";
import { Input } from "@medias/ui/input";
import { MorphingText } from "@medias/ui/morphing-text";
import { toast } from "@medias/ui/toast";
import { useSessionScope } from "@/hooks/use-session-scope";
import { useRetryDistribution, useUpdateScheduledDistribution } from "@/lib/queries";
import { userFacingErrorMessage } from "@/lib/frontend-errors";
import { useI18n } from "@/lib/i18n";
import { usePublishingTimeZone } from "@/context/publishing-timezone.context";
import { instantToWallClock, wallClockToInstant } from "@/lib/publishing-preferences";
import { platformDisplayName } from "@/lib/platforms";
import { isCancellablePublicationStatus } from "@/lib/publication-status";
import type { Distribution } from "@/types";
import { RescheduleButton } from "./reschedule-button";
import { formatPostDate } from "./posts-helpers";

function toLocalInputValue(value: string | null | undefined, timeZone: string): string {
  return value
    ? instantToWallClock(value, timeZone, false)
    : instantToWallClock(new Date(Date.now() + 60 * 60 * 1000), timeZone);
}

function RetryButton({ id, channelName }: { id: string; channelName: string }) {
  const { t, language } = useI18n();
  const retry = useRetryDistribution(useSessionScope());
  const applyRetry = () => {
    retry
      .mutateAsync(id)
      .then(() => toast(t("Retry queued"), { description: channelName, variant: "success" }))
      .catch((cause: unknown) =>
        toast(t("Could not retry this post"), {
          description: userFacingErrorMessage(cause, language),
          variant: "error",
        }),
      );
  };
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={retry.isPending}
      onClick={applyRetry}
      className="gap-1"
    >
      <RotateCw className="size-3" />
      {retry.isPending ? t("Retrying…") : t("Retry")}
    </Button>
  );
}

function RescheduleForm({
  distribution,
  channelName,
  onDone,
}: {
  distribution: Distribution;
  channelName: string;
  onDone: () => void;
}) {
  const { t, language } = useI18n();
  const timeZone = usePublishingTimeZone();
  const reschedule = useUpdateScheduledDistribution(useSessionScope());
  const [value, setValue] = useState(() => toLocalInputValue(distribution.scheduled_at, timeZone));
  const apply = () => {
    const next = value ? wallClockToInstant(value, timeZone) : null;
    if (!next) return;
    reschedule
      .mutateAsync({ id: distribution.id, input: { scheduled_at: next } })
      .then(() => {
        onDone();
        toast(t("Post rescheduled"), {
          description: t("{channel} scheduled for {date}", {
            channel: channelName,
            date: formatPostDate(next, timeZone, language) ?? next,
          }),
          variant: "success",
        });
      })
      .catch((cause: unknown) => {
        toast(t("Could not reschedule this post"), {
          description: userFacingErrorMessage(cause, language),
          variant: "error",
        });
      });
  };
  return (
    <div className="flex w-full items-center gap-2 rounded-control border border-line bg-surface p-2 transition duration-300 ease-(--ease-spring) motion-safe:starting:-translate-y-1 motion-safe:starting:scale-95 starting:opacity-0">
      <Input
        type="datetime-local"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        className="flex-1 bg-page"
      />
      <Button variant="default" size="sm" disabled={reschedule.isPending || !value} onClick={apply}>
        <MorphingText
          value={reschedule.isPending ? t("Saving…") : t("Apply")}
          locale={language}
          morphDigits={false}
        />
      </Button>
    </div>
  );
}

export function ChannelActions({
  distribution,
  status,
  channelName,
  canMutate,
  queueOwned,
  onCancel,
}: {
  distribution: Distribution;
  status: string;
  channelName: string;
  canMutate: boolean;
  queueOwned: boolean;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const cancellable = canMutate && isCancellablePublicationStatus(status);
  const retryable = canMutate && status === "failed" && distribution.failure?.retryable === true;
  const link = distribution.platform_url;
  if (!link && !retryable && !cancellable) return null;
  return (
    <div className="flex flex-wrap items-center justify-center gap-1.5 px-2">
      {link && (
        <Button asChild variant="outline" size="sm" className="gap-1">
          <a href={link} target="_blank" rel="noreferrer">
            <ExternalLink className="size-3" />
            {t("View on {platform}", {
              platform: platformDisplayName(distribution.platform),
            })}
          </a>
        </Button>
      )}
      {retryable && <RetryButton id={distribution.id} channelName={channelName} />}
      {cancellable && (
        <>
          <RescheduleButton
            queueOwned={queueOwned}
            onToggle={() => setRescheduleOpen((open) => !open)}
          />
          <Button
            variant="outline"
            size="sm"
            onClick={onCancel}
            className="gap-1 text-destructive border-destructive/30 hover:bg-destructive/10"
          >
            <Trash2 className="size-3" />
            {t("Cancel")}
          </Button>
        </>
      )}
      {cancellable && rescheduleOpen && (
        <RescheduleForm
          distribution={distribution}
          channelName={channelName}
          onDone={() => setRescheduleOpen(false)}
        />
      )}
    </div>
  );
}
