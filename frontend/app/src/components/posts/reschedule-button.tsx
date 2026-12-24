import { Button } from "@medias/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@medias/ui/tooltip";
import { toast } from "@medias/ui/toast";
import { CalendarDays } from "lucide-react";
import { useI18n } from "@/lib/i18n";

export function RescheduleButton({
  queueOwned,
  onToggle,
}: {
  queueOwned: boolean;
  onToggle: () => void;
}) {
  const { t } = useI18n();
  const content = (
    <>
      <CalendarDays className="size-3" />
      {t("Reschedule")}
    </>
  );
  if (!queueOwned) {
    return (
      <Button variant="outline" size="sm" onClick={onToggle} className="gap-1">
        {content}
      </Button>
    );
  }
  const reason = t("Remove this Post from its Queue before rescheduling.");
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            aria-disabled="true"
            onClick={() => toast(reason, { variant: "info" })}
            className="cursor-not-allowed gap-1 text-ink-3 active:scale-none"
          >
            {content}
          </Button>
        </TooltipTrigger>
        <TooltipContent>{reason}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
