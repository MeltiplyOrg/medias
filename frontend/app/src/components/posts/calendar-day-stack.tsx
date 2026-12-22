import type * as React from "react";
import { Button } from "@medias/ui/button";
import { cn } from "@medias/ui/utils";
import { useI18n } from "@/lib/i18n";
import { CalendarCellCard } from "./calendar-post-card";
import { normalizePostStatus, resolveRowCaption } from "./posts-helpers";
import { publicationStatusPresentation } from "./status-presentation";
import type { PostRow } from "./types";

const BACK_CARD_CLASS =
  "absolute bottom-2 rounded-card border border-line-strong shadow-card transition duration-300 ease-(--ease-spring) motion-reduce:transform-none motion-reduce:transition-none";

export function CalendarDayStack({
  rows,
  time,
  dateLabel,
  onOpen,
}: {
  rows: PostRow[];
  time: string;
  dateLabel: string;
  onOpen: (event: React.MouseEvent<HTMLButtonElement>) => void;
}) {
  const { t } = useI18n();
  const [top] = rows;
  const hidden = rows.length - 1;
  const { tone } = publicationStatusPresentation(normalizePostStatus(top));
  return (
    <div className="group/stack relative min-h-0 flex-1">
      {hidden > 1 && (
        <span
          aria-hidden="true"
          className={cn(
            BACK_CARD_CLASS,
            "inset-x-4 top-0 bg-inset group-hover/stack:-translate-x-1.5 group-hover/stack:-rotate-6",
          )}
        />
      )}
      {hidden > 0 && (
        <span
          aria-hidden="true"
          className={cn(
            BACK_CARD_CLASS,
            "inset-x-2 top-1 bg-surface group-hover/stack:translate-x-1.5 group-hover/stack:rotate-6",
          )}
        />
      )}
      <Button
        variant="ghost"
        data-tone={tone}
        aria-label={
          hidden > 0
            ? t("Show all {count} posts on {date}", { count: rows.length, date: dateLabel })
            : resolveRowCaption(top) || t("Untitled post")
        }
        className={cn(
          "absolute inset-x-0 bottom-0 block h-auto overflow-hidden rounded-card border border-line bg-surface p-0 shadow-card transition duration-300 ease-(--ease-spring) hover:border-line-strong hover:bg-surface group-hover/stack:-translate-y-0.5 motion-reduce:transform-none motion-reduce:transition-none",
          hidden > 1 ? "top-2.5" : hidden > 0 ? "top-2" : "top-0",
        )}
        onClick={onOpen}
      >
        <CalendarCellCard row={top} time={time} hidden={hidden} />
      </Button>
    </div>
  );
}
