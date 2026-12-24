import { Info, TriangleAlert } from "lucide-react";
import { Button } from "@medias/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@medias/ui/tooltip";
import { cn } from "@medias/ui/utils";
import { useI18n } from "@/lib/i18n";
import { formatAnalyticsTimestamp } from "./analytics-helpers";

export function AnalyticsMeasuredAsOf({
  end,
  rangeLabel,
  stale,
  lastSyncLabel,
}: {
  end: string | undefined;
  rangeLabel: string;
  stale: boolean;
  lastSyncLabel: string | null;
}) {
  const { t, language } = useI18n();
  return (
    <div className={cn("contents", end === undefined && "invisible")}>
      <p className="min-w-0 text-right @max-xl:mr-auto @max-xl:text-left">
        {t("{range} · measured as of {end}", {
          end: formatAnalyticsTimestamp(end ?? new Date().toISOString(), language),
          range: rangeLabel,
        })}
      </p>
      <TooltipProvider>
        <Tooltip toggleable>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-6"
              aria-label={t("About these numbers")}
            >
              {stale ? (
                <TriangleAlert className="size-3.5 text-orange" />
              ) : (
                <Info className="size-3.5" />
              )}
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            <p>
              {t(
                "Metrics are cumulative snapshots for posts published in this range, not activity during it.",
              )}
            </p>
            {lastSyncLabel !== null && <p className="mt-1">{lastSyncLabel}</p>}
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    </div>
  );
}
