import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Alert } from "@medias/ui/alert";
import { Button } from "@medias/ui/button";
import { MeasuredSkeleton } from "@medias/ui/measured-skeleton";
import { cn } from "@medias/ui/utils";
import { usePostDetailSurface } from "@/components/posts/post-detail-surface";
import { PostsDrawer } from "@/components/posts/posts-drawer";
import { useWorkspace } from "@/context/workspace.context";
import { userFacingErrorMessage } from "@/lib/frontend-errors";
import { useI18n } from "@/lib/i18n";
import type { Post, PublishingQueue } from "@/types";
import { LineupDays } from "./lineup-days";
import { useQueueLineup, type LineupView } from "./use-queue-lineup";

const REMOVABLE = new Set(["scheduled", "queued", "cancelled"]);

function DetailActions({ post, onRemove }: { post: Post; onRemove: (post: Post) => void }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { canWriteContent } = useWorkspace();
  const removable = post.distributions.every((outcome) => REMOVABLE.has(outcome.status));
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className="h-7 text-(length:--font-size-control)"
        onClick={() => void navigate({ href: `/posts?editPostId=${post.id}` })}
      >
        {t("Open Post")}
      </Button>
      {canWriteContent && removable && (
        <Button
          variant="ghost"
          size="sm"
          className="h-7 text-(length:--font-size-control)"
          onClick={() => onRemove(post)}
        >
          {t("Remove from Queue")}
        </Button>
      )}
    </>
  );
}

function LineupSample() {
  return (
    <div className="space-y-2">
      {[0, 1, 2].map((key) => (
        <div key={key} className="flex items-center gap-3">
          <span className="h-3 w-11 rounded-chip bg-muted" />
          <span className="size-3 rounded-full bg-muted" />
          <span className="h-18 flex-1 rounded-card bg-muted" />
        </div>
      ))}
    </div>
  );
}

export function QueueTimeline({
  queue,
  view,
  now,
  onAdd,
  onRemove,
}: {
  queue: PublishingQueue;
  view: LineupView;
  now: Date;
  onAdd?: () => void;
  onRemove: (post: Post) => void;
}) {
  const { t, language } = useI18n();
  const [pages, setPages] = useState(1);
  const [inspectedId, setInspectedId] = useState<string | null>(null);
  const lineup = useQueueLineup(queue, view, pages, now);
  const inspected = lineup.posts.find((post) => post.id === inspectedId);
  const detail = usePostDetailSurface({
    post: lineup.rows.find((row) => row.id === inspectedId) ?? null,
    canMutate: false,
    canDelete: false,
    onClose: () => setInspectedId(null),
    extraActions: inspected && (
      <DetailActions
        post={inspected}
        onRemove={(post) => {
          setInspectedId(null);
          onRemove(post);
        }}
      />
    ),
  });
  if (lineup.error)
    return (
      <Alert variant="destructive">
        {userFacingErrorMessage(lineup.error, language)}{" "}
        <Button variant="ghost" onClick={() => void lineup.refetch()}>
          {t("Refresh")}
        </Button>
      </Alert>
    );
  if (lineup.loading)
    return <MeasuredSkeleton label={t("Loading Posts…")} sample={<LineupSample />} />;
  return (
    <div
      className={cn("space-y-4 transition-opacity", lineup.updating && "opacity-60")}
      inert={lineup.updating}
    >
      {lineup.days.length === 0 ? (
        <p className="py-8 text-center text-sm text-ink-3">{t("Nothing sent yet.")}</p>
      ) : (
        <LineupDays
          days={lineup.days}
          todayKey={lineup.todayKey}
          now={now}
          onOpen={setInspectedId}
          onAdd={view === "upcoming" ? onAdd : undefined}
        />
      )}
      <div className="flex justify-center">
        <Button variant="ghost" size="sm" onClick={() => setPages((count) => count + 1)}>
          {view === "upcoming" ? t("Show later") : t("Show earlier")}
        </Button>
      </div>
      <PostsDrawer detail={detail} composer={null} />
    </div>
  );
}
