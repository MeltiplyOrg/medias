import { Tooltip, TooltipContent, TooltipTrigger } from "@meltiply/ui/tooltip";
import { cn } from "@meltiply/ui/utils";

export function RecoverableText({
  text,
  className,
  side = "bottom",
}: {
  text: string;
  className?: string;
  side?: "top" | "right" | "bottom" | "left";
}) {
  return (
    <Tooltip toggleable>
      <TooltipTrigger
        className={cn(
          "min-w-0 cursor-help truncate rounded-sm border-0 bg-transparent p-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          className,
        )}
      >
        {text}
      </TooltipTrigger>
      <TooltipContent side={side} className="whitespace-normal wrap-anywhere">
        {text}
      </TooltipContent>
    </Tooltip>
  );
}
