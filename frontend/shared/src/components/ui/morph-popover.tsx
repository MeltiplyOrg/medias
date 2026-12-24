import * as React from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@ui-sdk/react/popover";
import { AnimatePresence, domAnimation, LazyMotion, m, useIsPresent } from "motion/react";
import { cn } from "@medias/ui/utils";
import { renderPopupDiv } from "../primitives/state-render";
import { useContentSize } from "../primitives/use-content-size";
import { useReducedMotionPreference } from "../primitives/use-reduced-motion";
import { useLatchedValue } from "@medias/ui/use-latched-value";

const RESIZE_SPRING = { type: "spring", stiffness: 420, damping: 36 } as const;
const SLIDE_SPRING = { type: "spring", stiffness: 420, damping: 34 } as const;
const INSTANT = { duration: 0 } as const;
const FADE = { duration: 0.16, ease: "easeOut" } as const;
const SLIDE = {
  enter: (direction: number) => ({ x: direction * 32, opacity: 0, filter: "blur(4px)" }),
  center: { x: 0, opacity: 1, filter: "blur(0px)" },
  exit: (direction: number) => ({ x: direction * -32, opacity: 0, filter: "blur(4px)" }),
};
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

export interface MorphPanel {
  id: string;
  label: string;
  trigger: React.ReactElement;
  content: (close: () => void) => React.ReactNode;
  className?: string;
  frameClassName?: string;
  adornment?: React.ReactNode;
}

function Panel({
  direction,
  arrives,
  className,
  children,
}: {
  direction: number;
  arrives: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const reducedMotion = useReducedMotionPreference();
  const present = useIsPresent();
  const focusOnArrival = React.useCallback(
    (node: HTMLDivElement | null) => {
      if (arrives) node?.querySelector<HTMLElement>(FOCUSABLE)?.focus({ preventScroll: true });
    },
    [arrives],
  );
  return (
    <m.div
      ref={focusOnArrival}
      className={className}
      inert={!present}
      aria-hidden={present ? undefined : true}
      custom={direction}
      variants={SLIDE}
      initial="enter"
      animate="center"
      exit="exit"
      transition={reducedMotion ? INSTANT : { default: SLIDE_SPRING, opacity: FADE, filter: FADE }}
    >
      {children}
    </m.div>
  );
}

function MorphStage({
  panels,
  active,
  close,
}: {
  panels: readonly MorphPanel[];
  active: string;
  close: () => void;
}) {
  const reducedMotion = useReducedMotionPreference();
  const { contentRef, size } = useContentSize();
  const index = Math.max(
    0,
    panels.findIndex((panel) => panel.id === active),
  );
  const [shown, setShown] = React.useState({ index, direction: 1, switched: false });
  if (shown.index !== index) {
    setShown({ index, direction: index > shown.index ? 1 : -1, switched: true });
  }
  const panel = panels[index];
  return (
    <LazyMotion features={domAnimation} strict>
      <m.div
        className="relative flex justify-end overflow-hidden"
        initial={false}
        animate={{ ...size }}
        transition={reducedMotion ? INSTANT : RESIZE_SPRING}
      >
        <div
          ref={contentRef}
          className="relative h-fit w-max max-w-[calc(100vw-2rem)] min-w-50 shrink-0 self-start"
        >
          <AnimatePresence initial={false} mode="popLayout" custom={shown.direction}>
            {panel && (
              <Panel
                key={panel.id}
                direction={shown.direction}
                arrives={shown.switched}
                className={panel.className}
              >
                {panel.content(close)}
              </Panel>
            )}
          </AnimatePresence>
        </div>
      </m.div>
    </LazyMotion>
  );
}

export function MorphPopover({
  panels,
  className,
}: {
  panels: readonly MorphPanel[];
  className?: string;
}): React.ReactElement {
  const [open, setOpen] = React.useState(false);
  const [active, setActive] = React.useState("");
  const [anchor, setAnchor] = React.useState<HTMLDivElement | null>(null);
  const close = React.useCallback(() => setOpen(false), []);
  const staged = useLatchedValue(open ? panels : null) ?? panels;
  return (
    <Popover
      open={open}
      onOpenChange={(next) => setOpen(next)}
      onPayloadChange={(payload) => setActive(String(payload))}
    >
      <div ref={setAnchor} className={cn("flex items-center gap-1", className)}>
        {panels.map((panel) => (
          <div
            key={panel.id}
            className={cn("flex items-center rounded-control", panel.frameClassName)}
          >
            <PopoverTrigger payload={panel.id} render={panel.trigger} />
            {panel.adornment}
          </div>
        ))}
      </div>
      <PopoverContent
        anchor={anchor}
        align="end"
        sideOffset={6}
        collisionPadding={16}
        render={renderPopupDiv}
        aria-label={panels.find((panel) => panel.id === active)?.label}
        data-menu-surface=""
        data-lenis-prevent=""
        className="z-50 max-h-[min(36rem,var(--available-height))] max-w-[calc(100vw-2rem)] p-0"
      >
        <MorphStage panels={staged} active={active} close={close} />
      </PopoverContent>
    </Popover>
  );
}
