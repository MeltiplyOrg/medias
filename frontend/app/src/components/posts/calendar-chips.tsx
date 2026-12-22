import { Button } from "@medias/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@medias/ui/tooltip";
import { cn } from "@medias/ui/utils";
import { useI18n } from "@/lib/i18n";
import { normalizePostStatus, resolveRowCaption } from "./posts-helpers";
import { StatusBadge } from "./status-badge";
import { publicationStatusPresentation, PUBLICATION_ICON_TONE } from "./status-presentation";
import type { CalendarPeriod } from "./calendar-dates";
import type { CalendarSlot } from "./calendar-slots";
import type { PostRow } from "./types";

const MONTH_CHIP_TONE_CLASS = `
  border-line bg-inset hover:bg-inset/70
  data-[tone=accent]:border-accent/20 data-[tone=accent]:bg-accent-tint data-[tone=accent]:hover:bg-accent-tint/70
  data-[tone=green]:border-green/20 data-[tone=green]:bg-green-tint data-[tone=green]:hover:bg-green-tint/70
  data-[tone=orange]:border-orange/20 data-[tone=orange]:bg-orange-tint data-[tone=orange]:hover:bg-orange-tint/70
  data-[tone=red]:border-red/20 data-[tone=red]:bg-red-tint data-[tone=red]:hover:bg-red-tint/70
`;

export function CalendarSlotChip({ slot, now }: { slot: CalendarSlot; now?: Date }) {
  const { t } = useI18n();
  const elapsed = now ? new Date(slot.instant) <= now : false;
  return (
    <div
      data-slot-state="unfilled"
      className={cn(
        "flex min-w-0 items-center gap-1 rounded-control border border-dashed border-line-strong px-1 py-0.5 text-(length:--font-size-micro) text-ink-3",
        elapsed && "opacity-60",
      )}
    >
      <time dateTime={slot.instant} className="shrink-0 tabular-nums">
        {slot.time}
      </time>
      <span className="truncate">{elapsed ? t("Unfilled slot") : t("Open slot")}</span>
    </div>
  );
}

export function CalendarPostChip({
  row,
  mode,
  timed,
  time,
  onViewDetails,
}: {
  row: PostRow;
  mode: CalendarPeriod;
  timed: boolean;
  time: string;
  onViewDetails: (postId: string) => void;
}) {
  const { t, tStatus } = useI18n();
  const caption = resolveRowCaption(row) || t("Untitled post");
  const status = normalizePostStatus(row);
  const { tone, Icon } = publicationStatusPresentation(status);
  const month = mode === "month";
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="bare"
          data-tone={tone}
          onClick={() => onViewDetails(row.id)}
          className={cn(
            "min-w-0 justify-start text-left font-normal text-ink-2",
            month
              ? cn(
                  "h-5.5 gap-1.25 rounded-control border px-1.5 py-0 text-xs",
                  MONTH_CHIP_TONE_CLASS,
                )
              : "h-auto flex-col items-stretch gap-1.25 whitespace-normal rounded-control border border-line bg-surface px-2 py-1.75 hover:border-line-strong",
          )}
        >
          <span className="flex min-w-0 items-center gap-1.25">
            <Icon className={cn("size-2.75 shrink-0", PUBLICATION_ICON_TONE[tone])} />
            <span
              className={cn(
                month
                  ? "truncate"
                  : "line-clamp-2 text-(length:--font-size-control) font-medium leading-snug",
              )}
            >
              {timed && (
                <time dateTime={row.date} className="mr-1 font-medium tabular-nums">
                  {time}
                </time>
              )}
              {caption}
            </span>
          </span>
          {mode === "week" && (
            <span className="flex flex-wrap items-center gap-1.5 text-(length:--font-size-micro) text-ink-3">
              <StatusBadge status={status} />
              <time dateTime={row.date}>{time}</time>
            </span>
          )}
        </Button>
      </TooltipTrigger>
      <TooltipContent>
        {caption} · {tStatus(status)}
      </TooltipContent>
    </Tooltip>
  );
}
