import { Calendar, Layers, Save, Send } from "lucide-react";
import { SegmentedControl } from "@medias/ui/segmented-control";
import { useI18n } from "@/lib/i18n";
import type { Post } from "@/types";
import { PUBLISH_MODES, type PublishMode } from "./composer-content";
import { ComposerSection } from "./composer-section";
import { QueuePicker } from "./queue-picker";
import { ScheduleDateTime } from "./schedule-date-time";
import type { Translate } from "./provider-descriptor";
import type { ComposerSchedule } from "./use-composer-schedule";

export const PUBLISH_MODE_ICONS = {
  draft: Save,
  queue: Layers,
  schedule: Calendar,
  now: Send,
} as const;

function publishModeOption(mode: PublishMode, t: Translate): string {
  switch (mode) {
    case "draft":
      return t("Draft");
    case "queue":
      return t("Queue");
    case "schedule":
      return t("Schedule");
    case "now":
      return t("Now");
  }
}

export function PublishingSection({
  schedule,
  profileCount,
  membership,
  markDirty,
  onManageQueues,
}: {
  schedule: ComposerSchedule;
  profileCount: number;
  membership: Post["queue_membership"] | undefined;
  markDirty: () => void;
  onManageQueues: () => void;
}) {
  const { t } = useI18n();
  const { publishMode, setPublishMode } = schedule;
  return (
    <ComposerSection icon={Send} title={t("Publishing")}>
      <div className="@container">
        <SegmentedControl
          options={PUBLISH_MODES}
          value={publishMode}
          onChange={setPublishMode}
          label={t("Publishing")}
          wrap
          className="w-full *:grow *:basis-2/5 @sm:*:basis-auto"
          renderOption={(mode) => {
            const Icon = PUBLISH_MODE_ICONS[mode];
            return (
              <>
                <Icon className="size-3.5 shrink-0" />
                <span>{publishModeOption(mode, t)}</span>
              </>
            );
          }}
        />
      </div>

      {publishMode === "schedule" && (
        <ScheduleDateTime
          value={schedule.scheduleDate}
          timeZone={schedule.timeZone}
          onChange={(value) => {
            schedule.editScheduleDate(value);
            markDirty();
          }}
        />
      )}
      {publishMode === "queue" && (
        <QueuePicker
          schedule={schedule}
          profileCount={profileCount}
          membership={membership}
          onSelect={(queueId) => {
            schedule.setSelectedQueueId(queueId);
            markDirty();
          }}
          onManage={onManageQueues}
        />
      )}

      {publishMode === "queue" && (
        <p className="text-(length:--font-size-micro) text-ink-3">
          {t(
            "Assigns the next free future slot without changing your content or Channel settings.",
          )}
        </p>
      )}
    </ComposerSection>
  );
}
