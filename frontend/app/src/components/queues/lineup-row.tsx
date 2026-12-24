import { Plus } from "lucide-react";
import { Button } from "@medias/ui/button";
import type { StatusPillTone } from "@medias/ui/status-pill";
import { cn } from "@medias/ui/utils";
import { PostArt } from "@/components/posts/calendar-post-card";
import {
  normalizePostStatus,
  resolveRowProviders,
  rowTitle,
} from "@/components/posts/posts-helpers";
import { StatusBadge } from "@/components/posts/status-badge";
import { publicationStatusPresentation } from "@/components/posts/status-presentation";
import type { PostRow } from "@/components/posts/types";
import { PlatformIcon } from "@/components/primitives/platform-icon";
import { useI18n } from "@/lib/i18n";
import type { LineupEntry } from "./queue-lineup-model";

const KNOT_TONE: Record<StatusPillTone, string> = {
  accent: "bg-accent",
  green: "bg-green",
  orange: "bg-orange",
  red: "bg-red",
  neutral: "bg-ink-3",
};
export function LineupRail({ children }: { children?: React.ReactNode }) {
  return (
    <span aria-hidden="true" className="relative flex w-4 shrink-0 items-center justify-center">
      <span className="absolute inset-y-0 w-0.5 bg-line" />
      {children}
    </span>
  );
}

function Knot({ row, next, addable }: { row: PostRow | null; next: boolean; addable: boolean }) {
  const tone = row ? publicationStatusPresentation(normalizePostStatus(row)).tone : null;
  return (
    <LineupRail>
      {next && (
        <span className="absolute size-4 rounded-full bg-accent opacity-30 motion-safe:animate-ping" />
      )}
      <span
        className={cn(
          "relative rounded-full ring-4 ring-surface",
          tone
            ? cn("size-3", KNOT_TONE[tone])
            : cn("size-2.5 border-2 bg-surface", addable ? "border-accent" : "border-line-strong"),
        )}
      />
    </LineupRail>
  );
}

function ReservationCard({ row, onOpen }: { row: PostRow; onOpen: () => void }) {
  const { t } = useI18n();
  return (
    <Button
      variant="bare"
      data-queue-post={row.id}
      onClick={onOpen}
      className="flex h-auto w-full min-w-0 items-stretch justify-start gap-3 whitespace-normal rounded-card border border-line bg-surface p-2 text-left font-normal shadow-card transition duration-200 hover:border-line-strong motion-safe:hover:-translate-y-0.5"
    >
      <PostArt row={row} className="size-14 shrink-0 overflow-hidden rounded-control" />
      <span className="flex min-w-0 flex-1 flex-col justify-between gap-1 py-0.5">
        <span className="line-clamp-2 break-words text-sm font-medium text-ink">
          {rowTitle(row, t)}
        </span>
        <span className="flex min-w-0 items-center gap-2">
          <StatusBadge status={normalizePostStatus(row)} />
          <span className="ml-auto flex shrink-0 items-center gap-1.5 pr-1">
            {resolveRowProviders(row).map((provider) => (
              <PlatformIcon key={provider} provider={provider} className="size-3.5" />
            ))}
          </span>
        </span>
      </span>
    </Button>
  );
}

function OpenSlot({ onAdd }: { onAdd?: () => void }) {
  const { t } = useI18n();
  if (!onAdd)
    return (
      <span
        data-slot-state="unfilled"
        className="flex h-10 items-center rounded-card border border-dashed border-line-strong px-3 text-xs text-ink-3"
      >
        {t("Open slot")}
      </span>
    );
  return (
    <Button
      variant="bare"
      data-slot-state="next-free"
      onClick={onAdd}
      className="flex h-12 w-full justify-start gap-2 rounded-card border border-dashed border-accent px-3 text-sm font-medium text-accent transition duration-200 hover:bg-accent-tint"
    >
      <Plus className="size-4" aria-hidden="true" />
      {t("Add post")}
    </Button>
  );
}

export function LineupRow({
  entry,
  next,
  onOpen,
  onAdd,
}: {
  entry: LineupEntry;
  next: boolean;
  onOpen: (postId: string) => void;
  onAdd?: () => void;
}) {
  const { row } = entry;
  return (
    <li className="flex min-w-0 items-stretch gap-2 sm:gap-3">
      <time
        dateTime={entry.instant}
        className={cn(
          "w-11 shrink-0 self-center text-right text-xs tabular-nums",
          next ? "font-semibold text-accent" : "text-ink-3",
        )}
      >
        {entry.time}
      </time>
      <Knot row={row} next={next} addable={onAdd !== undefined} />
      <div className="min-w-0 flex-1 py-1">
        {row ? (
          <ReservationCard row={row} onOpen={() => onOpen(row.id)} />
        ) : (
          <OpenSlot onAdd={onAdd} />
        )}
      </div>
    </li>
  );
}
