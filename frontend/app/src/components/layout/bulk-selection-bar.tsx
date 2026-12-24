import { useContext, useLayoutEffect } from "react";
import { ArrowLeftRight, ListChecks, LoaderCircle, X, type LucideIcon } from "lucide-react";
import { Button } from "@medias/ui/button";
import { MorphingText } from "@medias/ui/morphing-text";
import { cn } from "@medias/ui/utils";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@medias/ui/tooltip";
import { useI18n } from "@/lib/i18n";
import { bulkSelectedMessage, PilotTrans } from "@/lib/lingui-pilot";
import { IslandContext } from "./island-context";
import { IslandPortal } from "./island-portal";

export interface BulkSelectionBarProps {
  count: number;
  actionLabel: string;
  busyLabel: string;
  actionIcon: LucideIcon;
  onClear: () => void;
  onSelectAll: () => void;
  onInvertSelection: () => void;
  onAction: () => void;
  busy?: boolean;
}

const DOCK_BUTTON = "shrink-0 opacity-85 hover:opacity-100 pointer-coarse:min-w-11";
const DOCK_DIVIDER = "mx-1 hidden h-4.5 w-px shrink-0 bg-island-ink/20 sm:block";

function SelectionButton({
  icon: Icon,
  label,
  busy,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  busy: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      variant="island"
      size="sm"
      className={cn(DOCK_BUTTON, "gap-1.5")}
      aria-label={label}
      disabled={busy}
      onClick={onClick}
    >
      <Icon className="size-3.5 shrink-0" aria-hidden="true" />
      <span className="hidden sm:inline">{label}</span>
    </Button>
  );
}

function DeselectButton({ busy, onClick }: { busy: boolean; onClick: () => void }) {
  const { t } = useI18n();
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="island"
            size="icon"
            className={cn(DOCK_BUTTON, "size-7")}
            aria-label={t("Deselect")}
            disabled={busy}
            onClick={onClick}
          >
            <X className="size-3.5" aria-hidden="true" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{t("Deselect")}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

export function BulkSelectionBar({
  count,
  actionLabel,
  busyLabel,
  actionIcon: ActionIcon,
  onClear,
  onSelectAll,
  onInvertSelection,
  onAction,
  busy = false,
}: BulkSelectionBarProps) {
  const { t, language } = useI18n();
  const island = useContext(IslandContext);
  const claim = island?.claim;
  const active = count > 0;
  useLayoutEffect(() => {
    if (active) return claim?.("selection");
  }, [active, claim]);
  if (!active) return null;
  const content = (
    <div data-selection-dock="" role="region" aria-label={t("Selection actions")}>
      <div className="flex min-w-0 items-center p-1 pl-3 sm:gap-1 sm:p-1.5 sm:pl-3.5">
        <span
          className="mr-1 shrink-0 text-(length:--font-size-control) font-semibold tabular-nums sm:mr-0"
          role="status"
          aria-live="polite"
        >
          <PilotTrans
            id="bulk.selected"
            message={bulkSelectedMessage}
            values={{ count }}
            components={{ count: <MorphingText value={count} locale={language} /> }}
          />
        </span>
        <span aria-hidden="true" className={DOCK_DIVIDER} />
        <SelectionButton
          icon={ListChecks}
          label={t("Select all")}
          busy={busy}
          onClick={onSelectAll}
        />
        <SelectionButton
          icon={ArrowLeftRight}
          label={t("Invert selection")}
          busy={busy}
          onClick={onInvertSelection}
        />
        <span aria-hidden="true" className={DOCK_DIVIDER} />
        <Button
          type="button"
          variant="island"
          size="sm"
          className={cn(DOCK_BUTTON, "min-w-0 shrink gap-1.5")}
          disabled={busy}
          onClick={onAction}
        >
          {busy ? (
            <LoaderCircle className="size-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <ActionIcon className="size-3.5 shrink-0" aria-hidden="true" />
          )}
          <span className="truncate max-xs:sr-only">{busy ? busyLabel : actionLabel}</span>
        </Button>
        <span aria-hidden="true" className={DOCK_DIVIDER} />
        <DeselectButton busy={busy} onClick={onClear} />
      </div>
    </div>
  );
  if (!island) return content;
  return <IslandPortal slot={island.slots.selection}>{content}</IslandPortal>;
}
