import { useContext, useLayoutEffect } from "react";
import { createPortal } from "react-dom";
import { ArrowLeftRight, ListChecks, LoaderCircle, X, type LucideIcon } from "lucide-react";
import { Button } from "@medias/ui/button";
import { MorphingText } from "@medias/ui/morphing-text";
import { cn } from "@medias/ui/utils";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@medias/ui/tooltip";
import { useI18n } from "@/lib/i18n";
import { bulkSelectedMessage, PilotTrans } from "@/lib/lingui-pilot";
import { IslandContext } from "./island-context";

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

const DOCK_BUTTON =
  "shrink-0 rounded-full text-island-ink opacity-85 hover:bg-island-ink/14 hover:text-island-ink hover:opacity-100";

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
      variant="ghost"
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
            variant="ghost"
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
      <div className="flex min-w-0 items-center gap-1 p-1.5 pl-3.5">
        <span
          className="shrink-0 text-(length:--font-size-control) font-semibold tabular-nums"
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
        <span aria-hidden="true" className="mx-1 h-4.5 w-px shrink-0 bg-island-ink/20" />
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
        <span aria-hidden="true" className="mx-1 h-4.5 w-px shrink-0 bg-island-ink/20" />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="min-w-0 gap-1.5 rounded-full text-island-ink opacity-85 hover:bg-island-ink/14 hover:text-island-ink hover:opacity-100"
          disabled={busy}
          onClick={onAction}
        >
          {busy ? (
            <LoaderCircle className="size-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <ActionIcon className="size-3.5 shrink-0" aria-hidden="true" />
          )}
          <span className="truncate">{busy ? busyLabel : actionLabel}</span>
        </Button>
        <span aria-hidden="true" className="mx-1 h-4.5 w-px shrink-0 bg-island-ink/20" />
        <DeselectButton busy={busy} onClick={onClear} />
      </div>
    </div>
  );
  if (!island) return content;
  const slot = island.slots.selection;
  return slot ? createPortal(content, slot) : null;
}
