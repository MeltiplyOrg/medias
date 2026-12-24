import type { ReactNode, RefObject } from "react";
import { m, useIsPresent } from "motion/react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { Button } from "@medias/ui/button";
import { useReducedMotionPreference } from "@medias/ui/use-reduced-motion";
import { cn } from "@medias/ui/utils";
import { useI18n } from "@/lib/i18n";
import {
  CROSSFADE,
  HOME_SPRING,
  INSTANT,
  MORPH_SPRING,
  type FanShape,
} from "./calendar-fan-motion";

const SWAP = { duration: 0.14 } as const;

interface FanPager {
  page: number;
  pages: number;
  range: { from: number; to: number; total: number };
  onTurn: (page: number) => void;
}

interface FanControlsProps {
  compact: boolean;
  dateLabel: string;
  pager: FanPager;
  closeRef: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}

function TurnButton({
  compact,
  label,
  disabled,
  onClick,
  children,
}: {
  compact: boolean;
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Button
      variant="ghost"
      size="icon"
      className={cn("rounded-full", compact ? "size-9" : "size-11")}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

function FanControls({ compact, dateLabel, pager, closeRef, onClose }: FanControlsProps) {
  const { t } = useI18n();
  const { page, pages, range, onTurn } = pager;
  const paged = pages > 1;
  return (
    <>
      <p className="px-1 text-xs font-semibold text-ink" aria-hidden="true">
        {dateLabel}
      </p>
      <div className={cn("flex items-center", !compact && "gap-0.5")}>
        {paged && (
          <TurnButton
            compact={compact}
            label={t("Previous posts")}
            disabled={page === 0}
            onClick={() => onTurn(page - 1)}
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
          </TurnButton>
        )}
        <Button
          ref={(node) => {
            if (node) closeRef.current = node;
          }}
          variant="outline"
          size="icon"
          className="size-11 rounded-full"
          aria-label={t("Close")}
          onClick={onClose}
        >
          <X className="size-4" aria-hidden="true" />
        </Button>
        {paged && (
          <TurnButton
            compact={compact}
            label={t("Next posts")}
            disabled={page === pages - 1}
            onClick={() => onTurn(page + 1)}
          >
            <ChevronRight className="size-4" aria-hidden="true" />
          </TurnButton>
        )}
      </div>
      {paged && (
        <p
          className="px-1 text-(length:--font-size-micro) tabular-nums text-ink-3"
          aria-live="polite"
        >
          {t("{from}–{to} of {total}", range)}
        </p>
      )}
    </>
  );
}

function hubMotion(shape: FanShape, cell: FanShape, closing: boolean, reduced: boolean) {
  if (reduced) {
    return {
      initial: { ...shape, opacity: 0 },
      animate: { ...shape, opacity: closing ? 0 : 1 },
      exit: { opacity: 0, pointerEvents: "none", transition: CROSSFADE },
      transition: { default: INSTANT, opacity: CROSSFADE },
    } as const;
  }
  return {
    initial: cell,
    animate: closing ? cell : shape,
    exit: { ...cell, pointerEvents: "none", transition: HOME_SPRING },
    transition: closing ? HOME_SPRING : MORPH_SPRING,
  } as const;
}

function CellFaceLayer({ closing, children }: { closing: boolean; children: ReactNode }) {
  const returning = { ...SWAP, delay: 0.1 };
  return (
    <m.div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-10"
      initial={{ opacity: 1 }}
      animate={{ opacity: closing ? 1 : 0 }}
      exit={{ opacity: 1, transition: returning }}
      transition={closing ? returning : SWAP}
    >
      {children}
    </m.div>
  );
}

function controlsMotion(closing: boolean, reduced: boolean) {
  if (reduced) {
    return { initial: false, animate: { opacity: 1, scale: 1 }, transition: CROSSFADE } as const;
  }
  const hidden = { opacity: 0, scale: 0.6 };
  return {
    initial: hidden,
    animate: closing ? hidden : { opacity: 1, scale: 1 },
    exit: { ...hidden, transition: SWAP },
    transition: closing ? SWAP : { ...MORPH_SPRING, delay: 0.08 },
  } as const;
}

export function CalendarFanHub({
  shape,
  cell,
  cellFace,
  closing,
  ...controls
}: FanControlsProps & {
  shape: FanShape;
  cell: FanShape;
  cellFace: ReactNode;
  closing: boolean;
}) {
  const reduced = useReducedMotionPreference();
  const settling = !useIsPresent() || closing;
  return (
    <m.div
      className={cn(
        "pointer-events-auto relative z-0 col-start-1 row-start-1 overflow-hidden rounded-card border bg-surface transition-shadow duration-150 starting:shadow-card",
        settling ? "border-line shadow-card" : "border-line-strong shadow-overlay",
      )}
      {...hubMotion(shape, cell, closing, reduced)}
    >
      {!reduced && <CellFaceLayer closing={closing}>{cellFace}</CellFaceLayer>}
      <m.div
        className="flex size-full flex-col items-center justify-center gap-1"
        {...controlsMotion(closing, reduced)}
      >
        <FanControls {...controls} />
      </m.div>
    </m.div>
  );
}
