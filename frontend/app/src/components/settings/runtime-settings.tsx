import { errorMessage } from "@meltiply/domain";
import { Alert } from "@meltiply/ui/alert";
import { Button } from "@meltiply/ui/button";
import { MeasuredSkeleton } from "@meltiply/ui/measured-skeleton";
import { StatusPill } from "@meltiply/ui/status-pill";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@meltiply/ui/table";
import { toast } from "@meltiply/ui/toast";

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
    <Table variant="spreadsheet" className="min-w-150" aria-label={t("Infrastructure queues")}>
      <TableHeader>
        <TableRow>
          <TableHead>{t("Queue")}</TableHead>
          <TableHead>{t("Backlog")}</TableHead>
          <TableHead>{t("Delayed")}</TableHead>
          <TableHead>{t("Oldest")}</TableHead>
          <TableHead>{t("Kind")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {(runtime.queues ?? []).map((queue) => (
          <TableRow key={queue.name}>
            <TableCell>
              <span className="font-mono text-xs text-ink">{queue.name}</span>
            </TableCell>
            <TableCell className="tabular-nums">{queue.backlog_count}</TableCell>
            <TableCell className="tabular-nums">{queue.delayed_count}</TableCell>
            <TableCell>
              <time dateTime={queue.oldest_message_at ?? undefined} className="text-xs text-ink-3">
                {dateTime(queue.oldest_message_at, language)}
              </time>
            </TableCell>
            <TableCell>
              <StatusPill tone={queue.dead_letter ? "red" : "neutral"}>
                {queue.dead_letter ? t("Dead letter") : t("Work queue")}
              </StatusPill>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function RuntimeStatusCards({ language, runtime, t }: RuntimePresentationProps) {
  const mailConfigured = runtime.mail?.configured === true;
  const mailStatus = mailConfigured ? "configured" : "unavailable";
  const deadLetterCount = (runtime.queues ?? [])
    .filter((queue) => queue.dead_letter)
    .reduce((total, queue) => total + queue.backlog_count, 0);

  return (
    <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <div className="rounded-card border border-line bg-surface p-3">
        <dt className="text-xs text-ink-3">{t("Processor")}</dt>
        <dd className="mt-2">
          <StatusPill tone={tone(runtime.processor?.status)}>
            {statusLabel(runtime.processor?.status, t)}
          </StatusPill>
        </dd>
        <dd className="mt-2 text-xs text-ink-3">
          {t("Checked")} {dateTime(runtime.processor?.checked_at, language)}
        </dd>
      </div>
      <div className="rounded-card border border-line bg-surface p-3">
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
    <Table variant="spreadsheet" className="min-w-130" aria-label={t("Cron schedules")}>
      <TableHeader>
        <TableRow>
          <TableHead>{t("Schedule")}</TableHead>
          <TableHead>{t("Scheduled")}</TableHead>
          <TableHead>{t("Delivered")}</TableHead>
          <TableHead>{t("Outcome")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {(runtime.schedules ?? []).map((schedule) => (
          <TableRow key={`${schedule.name}-${schedule.scheduled_at ?? "pending"}`}>
            <TableCell className="font-mono text-xs">{schedule.name}</TableCell>
            <TableCell className="text-xs text-ink-3">
              {dateTime(schedule.scheduled_at, language)}
            </TableCell>
            <TableCell className="text-xs text-ink-3">
              {dateTime(schedule.delivered_at, language)}
            </TableCell>
            <TableCell className="text-xs">{schedule.outcome}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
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
    <Table variant="spreadsheet" className="min-w-150" aria-label={t("Dead letters")}>
      <TableHeader>
        <TableRow>
          <TableHead>{t("Job")}</TableHead>
          <TableHead>{t("Queue")}</TableHead>
          <TableHead>{t("Created")}</TableHead>
          <TableHead>{t("Attempts")}</TableHead>
          <TableHead>{t("Actions")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {deadLetters.length === 0 ? (
          <TableRow>
            <TableCell colSpan={5} className="h-10 text-sm text-ink-2">
              {t("No dead-letter items.")}
            </TableCell>
          </TableRow>
        ) : (
          deadLetters.map((job) => (
            <TableRow key={job.id}>
              <TableCell className="font-mono text-xs text-ink">{job.id}</TableCell>
              <TableCell className="font-mono text-xs">{job.queue}</TableCell>
              <TableCell className="text-xs text-ink-3">
                {dateTime(job.created_at, language)}
              </TableCell>
              <TableCell className="tabular-nums">{job.attempts}</TableCell>
              <TableCell>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={replayPending}
                  onClick={() => onReplay({ jobId: job.id, queue: job.queue })}
                >
                  {t("Replay")}
                </Button>
              </TableCell>
            </TableRow>
          ))
        )}
      </TableBody>
    </Table>
  );
}

function RuntimeTables({ language, onReplay, replayPending, runtime, t }: ReplayPresentationProps) {
  return (
    <>
      <section aria-labelledby="infrastructure-queues" className="space-y-2">
        <h3 id="infrastructure-queues" className="text-sm font-medium text-ink">
          {t("Infrastructure queues")}
        </h3>
        <div className="overflow-auto rounded-card border border-line bg-surface">
          <QueueTable language={language} runtime={runtime} t={t} />
        </div>
      </section>

      <section aria-labelledby="cron-schedules" className="space-y-2">
        <h3 id="cron-schedules" className="text-sm font-medium text-ink">
          {t("Cron schedules")}
        </h3>
        <div className="overflow-auto rounded-card border border-line bg-surface">
          <ScheduleTable language={language} runtime={runtime} t={t} />
        </div>
      </section>

      <section aria-labelledby="dead-letters" className="space-y-2">
        <h3 id="dead-letters" className="text-sm font-medium text-ink">
          {t("Dead letters")}
        </h3>
        <div className="overflow-auto rounded-card border border-line bg-surface">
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
    <div className="space-y-5">
      <div className="space-y-1">
        <h2 className="text-sm font-semibold text-ink">{t("Runtime")}</h2>
        <p className="max-w-3xl text-sm text-ink-2">
          {t(
            "Infrastructure queues move background work. They are separate from Publishing Queues, which define posting slots.",
          )}
        </p>
      </div>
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
