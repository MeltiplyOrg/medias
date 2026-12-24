import type * as React from "react";
import { Button } from "@medias/ui/button";
import { cn } from "@medias/ui/utils";
import { useI18n } from "@/lib/i18n";
import { CalendarCellFace } from "./calendar-post-card";
import { normalizePostStatus, rowTitle } from "./posts-helpers";
import { publicationStatusPresentation } from "./status-presentation";
import type { PostRow } from "./types";

export function CalendarDayStack({
  rows,
  formatTime,
  dateLabel,
  lifted = false,
  onOpen,
}: {
  rows: PostRow[];
  formatTime: (date: string) => string;
  dateLabel: string;
  lifted?: boolean;
  onOpen: (event: React.MouseEvent<HTMLButtonElement>) => void;
}) {
  const { t } = useI18n();
  const [first] = rows;
  const busy = rows.length > 1;
  const { tone } = publicationStatusPresentation(normalizePostStatus(first));
  return (
    <div data-day-card="" className={cn("relative min-h-0 flex-1", lifted && "opacity-0")}>
      <Button
        variant="bare"
        data-tone={busy ? undefined : tone}
        data-day-fan={busy ? "" : undefined}
        aria-haspopup={busy ? "dialog" : undefined}
        aria-label={
          busy
            ? t("Show all {count} posts on {date}", { count: rows.length, date: dateLabel })
            : rowTitle(first, t)
        }
        className="absolute inset-0 block h-auto overflow-hidden rounded-card border border-line bg-surface p-0 shadow-card transition-transform duration-300 ease-(--ease-spring) hover:-translate-y-0.5 hover:border-line-strong motion-reduce:transform-none motion-reduce:transition-none"
        onClick={onOpen}
      >
        <CalendarCellFace rows={rows} formatTime={formatTime} />
      </Button>
    </div>
  );
}
