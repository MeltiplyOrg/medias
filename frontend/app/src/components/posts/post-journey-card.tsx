import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { CalendarClock } from "lucide-react";
import { Card } from "@medias/ui/card";
import { Journey } from "@medias/ui/journey";
import { useI18n } from "@/lib/i18n";
import { usePublishingTimeZone } from "@/context/publishing-timezone.context";
import {
  formatRelativeTime,
  resolvePostProgress,
  resolveStageTime,
  type JourneyStage,
  type PostProgress,
} from "./post-journey";
import { formatPostDate } from "./posts-helpers";
import type { PostDetailItem, PostRow } from "./types";

function StageDetail({
  stage,
  post,
  item,
  now,
}: {
  stage: JourneyStage;
  post: PostRow;
  item?: PostDetailItem;
  now: number;
}) {
  const { t, language } = useI18n();
  const timeZone = usePublishingTimeZone();
  const value = resolveStageTime(stage, post, item);
  const label = formatPostDate(value, timeZone, language);
  const queue = stage === "scheduled" ? post.post?.queue_membership : null;
  const total = post.post?.attachments.length ?? 0;
  const used = item?.attachments.length ?? total;
  return (
    <p className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1">
      {stage === "media" && (
        <span className="font-medium text-ink">
          {t("Attachments")}: {used === total ? used : `${used}/${total}`}
        </span>
      )}
      {value && label ? (
        <>
          <time className="font-medium text-ink tabular-nums" dateTime={value}>
            {label}
          </time>
          <span className="text-ink-3">{formatRelativeTime(value, language, now)}</span>
        </>
      ) : (
        <span className="text-ink-3">{t("Not yet")}</span>
      )}
      {queue && (
        <Link
          className="inline-flex min-w-0 items-center gap-1 break-words text-accent-ink underline"
          to="/queues"
        >
          <CalendarClock className="size-3 shrink-0" aria-hidden="true" />
          {queue.queue_name}
        </Link>
      )}
    </p>
  );
}

function useStageLabels(progress: PostProgress): string[] {
  const { t, tStatus } = useI18n();
  const generic: Record<JourneyStage, string> = {
    draft: t("Drafted"),
    media: t("Media uploaded"),
    scheduled: tStatus("scheduled"),
    publishing: t("Publishing"),
    published: tStatus("published"),
  };
  return progress.stages.map((stage, index) =>
    index === progress.current && progress.scheduled ? tStatus(progress.status) : generic[stage],
  );
}

function useOpenedAt(postId: string) {
  const read = () => ({ postId, now: Date.now() });
  const [opened, setOpened] = useState(read);
  if (opened.postId !== postId) setOpened(read);
  return opened.now;
}

export function PostJourneyCard({
  post,
  item,
  children,
}: {
  post: PostRow;
  item?: PostDetailItem;
  children?: React.ReactNode;
}) {
  const { t } = useI18n();
  const now = useOpenedAt(post.id);
  const progress = resolvePostProgress(post, item, now);
  const labels = useStageLabels(progress);
  return (
    <Card className="flex shrink-0 flex-col gap-3 px-2 py-4">
      <Journey
        subject={`${post.id}:${item?.id ?? ""}`}
        label={t("Post progress")}
        current={progress.current}
        tone={progress.tone}
        progress={progress.progress}
        live={progress.live}
        steps={progress.stages.map((stage, index) => ({
          id: stage,
          label: labels[index] ?? stage,
          detail: <StageDetail stage={stage} post={post} item={item} now={now} />,
        }))}
      />
      {children}
    </Card>
  );
}
