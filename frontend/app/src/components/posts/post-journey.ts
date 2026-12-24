import type { JourneyTone } from "@medias/ui/journey";
import { resolvePublicationStatus, type PublicationStatus } from "@/lib/publication-status";
import type { PostDetailItem, PostRow } from "./types";

export type JourneyStage = "draft" | "media" | "scheduled" | "publishing" | "published";

export interface PostProgress {
  stages: JourneyStage[];
  current: number;
  status: PublicationStatus;
  scheduled: boolean;
  tone: JourneyTone;
  progress: number | "busy";
  live: boolean;
}

interface StatusStage {
  stage: JourneyStage;
  tone: JourneyTone;
  motion: "busy" | "waiting" | "still";
}

const STATUS_STAGES: Record<Exclude<PublicationStatus, "draft">, StatusStage> = {
  scheduled: { stage: "scheduled", tone: "accent", motion: "waiting" },
  queued: { stage: "publishing", tone: "accent", motion: "busy" },
  processing: { stage: "publishing", tone: "accent", motion: "busy" },
  awaiting_provider: { stage: "publishing", tone: "accent", motion: "busy" },
  delivered: { stage: "published", tone: "neutral", motion: "still" },
  published: { stage: "published", tone: "green", motion: "still" },
  failed: { stage: "publishing", tone: "red", motion: "still" },
  needs_reconciliation: { stage: "publishing", tone: "orange", motion: "still" },
  cancel_requested: { stage: "scheduled", tone: "orange", motion: "busy" },
  cancelled: { stage: "scheduled", tone: "neutral", motion: "still" },
  unknown: { stage: "scheduled", tone: "neutral", motion: "still" },
};

function elapsed(from: string, to: string, now: number): number {
  const start = Date.parse(from);
  const span = Date.parse(to) - start;
  const fraction = span > 0 ? (now - start) / span : 0;
  return Number.isFinite(fraction) ? Math.min(0.92, Math.max(0.08, fraction)) : 0;
}

export function resolvePostProgress(
  post: PostRow,
  item: PostDetailItem | undefined,
  now: number,
): PostProgress {
  const media = (item?.attachments.length ?? post.post?.attachments.length ?? 0) > 0;
  const stages: JourneyStage[] = media
    ? ["draft", "media", "scheduled", "publishing", "published"]
    : ["draft", "scheduled", "publishing", "published"];
  const distribution = item?.distribution;
  const status = resolvePublicationStatus(item?.status ?? post.status);
  if (status === "draft" || (post.post && !distribution)) {
    const current = media ? 1 : 0;
    return {
      stages,
      current,
      status: "draft",
      scheduled: false,
      tone: "accent",
      progress: 0,
      live: false,
    };
  }
  const { stage, tone, motion } = STATUS_STAGES[status];
  const waiting = motion === "waiting";
  return {
    stages,
    current: stages.indexOf(stage),
    status,
    scheduled: true,
    tone,
    progress:
      motion === "busy"
        ? "busy"
        : waiting && distribution?.scheduled_at
          ? elapsed(distribution.created_at, distribution.scheduled_at, now)
          : 0,
    live: motion !== "still",
  };
}

function plannedTime(item: PostDetailItem | undefined): string | null {
  return item?.distribution?.scheduled_at ?? item?.calendarEvent?.scheduled_at ?? null;
}

const STAGE_TIMES: Record<
  JourneyStage,
  (post: PostRow, item: PostDetailItem | undefined) => string | null | undefined
> = {
  draft: (post) => post.post?.created_at,
  media: (post) =>
    post.post?.attachments
      .map((attachment) => attachment.asset.created_at)
      .sort()
      .at(-1),
  scheduled: (_, item) => plannedTime(item),
  publishing: (_, item) =>
    item?.distribution?.failure?.last_occurred_at ??
    item?.distribution?.last_attempt_at ??
    plannedTime(item),
  published: (_, item) =>
    item?.distribution?.published_at ?? item?.calendarEvent?.published_at ?? plannedTime(item),
};

export function resolveStageTime(
  stage: JourneyStage,
  post: PostRow,
  item: PostDetailItem | undefined,
): string | null {
  return STAGE_TIMES[stage](post, item) ?? null;
}

export function formatRelativeTime(value: string, language: string, now: number): string {
  const seconds = (Date.parse(value) - now) / 1000;
  const [unit, size]: [Intl.RelativeTimeFormatUnit, number] =
    Math.abs(seconds) >= 86_400
      ? ["day", 86_400]
      : Math.abs(seconds) >= 3600
        ? ["hour", 3600]
        : ["minute", 60];
  return new Intl.RelativeTimeFormat(language, { numeric: "auto" }).format(
    Math.round(seconds / size),
    unit,
  );
}
