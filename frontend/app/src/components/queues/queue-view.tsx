import { DynamicIslandSwap } from "@medias/ui/dynamic-island";
import { SegmentedControl } from "@medias/ui/segmented-control";
import { PostsDrawer } from "@/components/posts/posts-drawer";
import { useWorkspace } from "@/context/workspace.context";
import { useI18n } from "@/lib/i18n";
import { useChoicePreference } from "@/lib/use-view-preference";
import type { Post, PublishingQueue } from "@/types";
import { QueueRhythm } from "./queue-rhythm";
import { QueueTimeline } from "./queue-timeline";
import { useQueueClock, type LineupView } from "./use-queue-lineup";
import { useQueueComposer } from "./use-queue-composer";

const VIEWS = ["upcoming", "sent"] as const;

export function QueueView({
  queue,
  onEdit,
  onRemove,
}: {
  queue: PublishingQueue;
  onEdit?: () => void;
  onRemove: (post: Post) => void;
}) {
  const { t } = useI18n();
  const { canWriteContent } = useWorkspace();
  const now = useQueueClock();
  const [view, setView] = useChoicePreference<LineupView>("queue-lineup", VIEWS, "upcoming");
  const composer = useQueueComposer(queue);
  return (
    <div className="space-y-5">
      <QueueRhythm queue={queue} now={now} onEdit={onEdit} />
      <section aria-label={t("Queue Posts")} className="space-y-3">
        <div className="flex justify-end">
          <SegmentedControl
            options={VIEWS}
            value={view}
            onChange={setView}
            label={t("Queue Posts")}
            renderOption={(option) => (option === "upcoming" ? t("Upcoming") : t("Sent"))}
          />
        </div>
        <DynamicIslandSwap id={view} direction={view === "sent" ? 1 : -1} className="-mx-2">
          <div className="px-2 pb-1">
            <QueueTimeline
              queue={queue}
              view={view}
              now={now}
              onAdd={canWriteContent ? composer.openComposer : undefined}
              onRemove={onRemove}
            />
          </div>
        </DynamicIslandSwap>
      </section>
      <PostsDrawer detail={null} composer={composer.surface} />
    </div>
  );
}
