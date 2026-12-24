import { errorMessage } from "@medias/domain";
import { Alert } from "@medias/ui/alert";
import { Button } from "@medias/ui/button";
import { MeasuredSkeleton } from "@medias/ui/measured-skeleton";
import { StatusPill } from "@medias/ui/status-pill";
import { TableHead, TableRow } from "@medias/ui/table";
import { toast } from "@medias/ui/toast";

import {
  StackedBody,
  StackedCell,
  StackedHeader,
  StackedLabel,
  StackedRow,
  StackedTable,
} from "@/components/settings/stacked-table";
import { useSessionScope } from "@/hooks/use-session-scope";
import type { InstallationRuntimeStatus } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { useInstallationRuntime, useReplayInstallationDeadLetter } from "@/lib/queries";

type Translate = (message: string) => string;
type ReplayTarget = { jobId: string; queue: string };
type RuntimePresentationProps = {
  language: string;
  runtime: InstallationRuntimeStatus;
  t: Translate;
};
type ReplayPresentationProps = RuntimePresentationProps & {
  onReplay: (target: ReplayTarget) => void;
  replayPending: boolean;
};

function dateTime(value: string | null | undefined, language: string): string {
  return value ? new Date(value).toLocaleString(language) : "—";
}

function tone(status: string | undefined): "green" | "neutral" | "red" {
  if (status === "online" || status === "running" || status === "configured") return "green";
  if (status === "offline" || status === "stopping" || status === "unavailable") return "red";
  return "neutral";
}

function statusLabel(status: string | undefined, t: Translate): string {
  if (status === "online") return t("Online");
  if (status === "offline") return t("Offline");
  if (status === "running") return t("Running");
  if (status === "stopping") return t("Stopping");
  if (status === "unavailable") return t("Unavailable");
  return t("Unknown");
}

function QueueTable({ language, runtime, t }: RuntimePresentationProps) {
  return (
    <StackedTable variant="spreadsheet" aria-label={t("Infrastructure queues")}>
      <StackedHeader>
        <TableRow>
          <TableHead>{t("Queue")}</TableHead>
          <TableHead>{t("Backlog")}</TableHead>
          <TableHead>{t("Delayed")}</TableHead>
          <TableHead>{t("Oldest")}</TableHead>
          <TableHead>{t("Kind")}</TableHead>
        </TableRow>
      </StackedHeader>
      <StackedBody>
        {(runtime.queues ?? []).map((queue) => (
          <StackedRow key={queue.name}>
            <StackedCell className="@max-xl:w-full">
              <span className="break-all font-mono text-xs text-ink">{queue.name}</span>
            </StackedCell>
            <StackedCell className="tabular-nums">
              <StackedLabel>{t("Backlog")}</StackedLabel>
              {queue.backlog_count}
            </StackedCell>
            <StackedCell className="tabular-nums">
              <StackedLabel>{t("Delayed")}</StackedLabel>
              {queue.delayed_count}
            </StackedCell>
            <StackedCell className="@max-xl:w-full">
              <StackedLabel>{t("Oldest")}</StackedLabel>
              <time dateTime={queue.oldest_message_at ?? undefined} className="text-xs text-ink-3">
                {dateTime(queue.oldest_message_at, language)}
              </time>
            </StackedCell>
            <StackedCell className="@max-xl:ml-auto">
              <StatusPill tone={queue.dead_letter ? "red" : "neutral"}>
                {queue.dead_letter ? t("Dead letter") : t("Work queue")}
              </StatusPill>
            </StackedCell>
          </StackedRow>
        ))}
      </StackedBody>
    </StackedTable>
  );
}

function RuntimeStatusCards({ language, runtime, t }: RuntimePresentationProps) {
  const mailConfigured = runtime.mail?.configured === true;
  const mailStatus = mailConfigured ? "configured" : "unavailable";
  const deadLetterCount = (runtime.queues ?? [])
    .filter((queue) => queue.dead_letter)
    .reduce((total, queue) => total + queue.backlog_count, 0);

  return (
    <dl className="grid grid-cols-2 gap-3 @3xl:grid-cols-3">
      <div className="col-span-2 rounded-card border border-line bg-surface p-3 @3xl:col-span-1">
        <dt className="text-xs text-ink-3">{t("Dispatcher")}</dt>
        <dd className="mt-2">
          <StatusPill tone={tone(runtime.dispatcher?.status)}>
            {statusLabel(runtime.dispatcher?.status, t)}
          </StatusPill>
        </dd>
        <dd className="mt-2 text-xs text-ink-3">
          {t("Last run")} {dateTime(runtime.dispatcher?.last_run_at, language)}
        </dd>
      </div>
      <div className="rounded-card border border-line bg-surface p-3">
        <dt className="text-xs text-ink-3">{t("Mail")}</dt>
        <dd className="mt-2">
          <StatusPill tone={tone(mailStatus)}>
            {mailConfigured ? t("Configured") : t("Not configured")}
          </StatusPill>
        </dd>
      </div>
      <div className="rounded-card border border-line bg-surface p-3">
        <dt className="text-xs text-ink-3">{t("Dead letters")}</dt>
        <dd className="mt-2 text-lg font-semibold tabular-nums text-ink">{deadLetterCount}</dd>
        <dd className="mt-2 text-xs text-ink-3">{t("Across infrastructure queues")}</dd>
      </div>
    </dl>
  );
}

function ScheduleTable({ language, runtime, t }: RuntimePresentationProps) {
  return (
    <StackedTable variant="spreadsheet" aria-label={t("Cron schedules")}>
      <StackedHeader>
        <TableRow>
          <TableHead>{t("Schedule")}</TableHead>
          <TableHead>{t("Scheduled")}</TableHead>
          <TableHead>{t("Delivered")}</TableHead>
          <TableHead>{t("Outcome")}</TableHead>
        </TableRow>
      </StackedHeader>
      <StackedBody>
        {(runtime.schedules ?? []).map((schedule) => (
          <StackedRow key={`${schedule.name}-${schedule.scheduled_at ?? "pending"}`}>
            <StackedCell className="font-mono text-xs @max-xl:flex-1">{schedule.name}</StackedCell>
            <StackedCell className="text-xs text-ink-3 @max-xl:order-1 @max-xl:w-full">
              <StackedLabel>{t("Scheduled")}</StackedLabel>
              {dateTime(schedule.scheduled_at, language)}
            </StackedCell>
            <StackedCell className="text-xs text-ink-3 @max-xl:order-1 @max-xl:w-full">
              <StackedLabel>{t("Delivered")}</StackedLabel>
              {dateTime(schedule.delivered_at, language)}
            </StackedCell>
            <StackedCell className="text-xs">{schedule.outcome}</StackedCell>
          </StackedRow>
        ))}
      </StackedBody>
    </StackedTable>
  );
}

function DeadLetterTable({
  language,
  onReplay,
  replayPending,
  runtime,
  t,
}: ReplayPresentationProps) {
  const deadLetters = runtime.dead_letters ?? [];

  return (
    <StackedTable variant="spreadsheet" aria-label={t("Dead letters")}>
      <StackedHeader>
        <TableRow>
          <TableHead>{t("Job")}</TableHead>
          <TableHead>{t("Queue")}</TableHead>
          <TableHead>{t("Created")}</TableHead>
          <TableHead>{t("Attempts")}</TableHead>
          <TableHead>{t("Actions")}</TableHead>
        </TableRow>
      </StackedHeader>
      <StackedBody>
        {deadLetters.length === 0 ? (
          <StackedRow>
            <StackedCell colSpan={5} className="h-10 text-sm text-ink-2">
              {t("No dead-letter items.")}
            </StackedCell>
          </StackedRow>
        ) : (
          deadLetters.map((job) => (
            <StackedRow key={job.id}>
              <StackedCell className="font-mono text-xs text-ink @max-xl:w-full @max-xl:break-all">
                {job.id}
              </StackedCell>
              <StackedCell className="font-mono text-xs @max-xl:w-full">
                <StackedLabel>{t("Queue")}</StackedLabel>
                {job.queue}
              </StackedCell>
              <StackedCell className="text-xs text-ink-3">
                <StackedLabel>{t("Created")}</StackedLabel>
                {dateTime(job.created_at, language)}
              </StackedCell>
              <StackedCell className="tabular-nums">
                <StackedLabel>{t("Attempts")}</StackedLabel>
                {job.attempts}
              </StackedCell>
              <StackedCell className="@max-xl:ml-auto">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={replayPending}
                  onClick={() => onReplay({ jobId: job.id, queue: job.queue })}
                >
                  {t("Replay")}
                </Button>
              </StackedCell>
            </StackedRow>
          ))
        )}
      </StackedBody>
    </StackedTable>
  );
}

function RuntimeTables({ language, onReplay, replayPending, runtime, t }: ReplayPresentationProps) {
  return (
    <>
      <section aria-labelledby="infrastructure-queues" className="space-y-2">
        <h3 id="infrastructure-queues" className="text-sm font-medium text-ink">
          {t("Infrastructure queues")}
        </h3>
        <div className="@container overflow-auto rounded-card border border-line bg-surface">
          <QueueTable language={language} runtime={runtime} t={t} />
        </div>
      </section>

      <section aria-labelledby="cron-schedules" className="space-y-2">
        <h3 id="cron-schedules" className="text-sm font-medium text-ink">
          {t("Cron schedules")}
        </h3>
        <div className="@container overflow-auto rounded-card border border-line bg-surface">
          <ScheduleTable language={language} runtime={runtime} t={t} />
        </div>
      </section>

      <section aria-labelledby="dead-letters" className="space-y-2">
        <h3 id="dead-letters" className="text-sm font-medium text-ink">
          {t("Dead letters")}
        </h3>
        <div className="@container overflow-auto rounded-card border border-line bg-surface">
          <DeadLetterTable
            language={language}
            onReplay={onReplay}
            replayPending={replayPending}
            runtime={runtime}
            t={t}
          />
        </div>
      </section>
    </>
  );
}

export function RuntimeSettings({ enabled }: { enabled: boolean }) {
  const { t, language } = useI18n();
  const scope = useSessionScope();
  const runtimeQuery = useInstallationRuntime(scope, enabled);
  const replay = useReplayInstallationDeadLetter(scope);
  const runtime = runtimeQuery.data;

  const runReplay = (target: ReplayTarget) => {
    replay.mutate(target, {
      onError: (cause) => {
        toast(t("The dead-letter item could not be replayed"), {
          description: errorMessage(cause, t("Try again in a moment.")),
          variant: "error",
        });
      },
      onSuccess: () => {
        toast(t("Dead-letter item replayed"), {
          description: t("The job returned to its work queue."),
          variant: "success",
        });
      },
    });
  };

  if (!enabled) return null;
  if (runtimeQuery.isPending) {
    return (
      <MeasuredSkeleton
        label={t("Loading runtime status…")}
        sample={<div className="h-48 rounded-card border border-line bg-surface" />}
      />
    );
  }
  if (runtimeQuery.error || !runtime) {
    return <Alert variant="destructive">{t("Runtime status could not be loaded.")}</Alert>;
  }
  if (!runtime.available) {
    return (
      <Alert>{t("Runtime operations are available only on self-hosted installations.")}</Alert>
    );
  }

  return (
    <div className="@container space-y-5">
      <p className="max-w-3xl text-sm text-ink-2">
        {t(
          "Infrastructure queues move background work. They are separate from Publishing Queues, which define posting slots.",
        )}
      </p>
      <RuntimeStatusCards language={language} runtime={runtime} t={t} />
      <RuntimeTables
        language={language}
        onReplay={runReplay}
        replayPending={replay.isPending}
        runtime={runtime}
        t={t}
      />
    </div>
  );
}
