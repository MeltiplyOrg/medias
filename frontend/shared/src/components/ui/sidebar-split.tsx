import { useEffect, useRef, useState } from "react";
import {
  createResizableController,
  Resizable,
  ResizableHandle,
  ResizablePanel,
} from "@ui-sdk/react/resizable";
import { cn } from "@medias/ui/utils";

export const SIDEBAR_SIZE = { collapsed: 64, min: 200, initial: 252, max: 360 } as const;

const SPRING =
  "motion-safe:in-data-animate:transition-[flex-basis] motion-safe:in-data-animate:duration-500 motion-safe:in-data-animate:ease-(--ease-spring)";
const PEOPLE_REASONS = new Set(["drag", "step-key", "collapse"]);

export interface SidebarLayout {
  collapsed: boolean;
  width?: number;
}

function useHeldWidth(
  controller: ReturnType<typeof createResizableController>,
  collapsed: boolean,
  target: number,
) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const previousCollapsed = useRef(collapsed);
  const reported = useRef(target);
  useEffect(() => {
    const element = rootRef.current;
    if (!element) return;
    if (previousCollapsed.current !== collapsed) element.dataset.animate = "";
    previousCollapsed.current = collapsed;
    const apply = () => {
      if (element.dataset.dragging === undefined) controller.resize("sidebar", `${target}px`);
    };
    if (target !== reported.current) apply();
    reported.current = target;
    let frame = 0;
    let span = element.clientWidth;
    const observer = new ResizeObserver(() => {
      if (element.clientWidth === span) return;
      span = element.clientWidth;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(apply);
    });
    observer.observe(element);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [collapsed, controller, target]);
  return {
    rootRef,
    pixels: (percent = 0) => (percent / 100) * (rootRef.current?.clientWidth ?? 0),
    remember: (width: number) => {
      reported.current = width;
    },
  };
}

export function SidebarSplit({
  sidebar,
  children,
  collapsed,
  width = SIDEBAR_SIZE.initial,
  onLayout,
  handleLabel,
  inert,
}: {
  sidebar: React.ReactNode;
  children: React.ReactNode;
  collapsed: boolean;
  width?: number;
  onLayout: (layout: SidebarLayout) => void;
  handleLabel: string;
  inert?: boolean;
}): React.ReactElement {
  const [controller] = useState(createResizableController);
  const target = collapsed ? SIDEBAR_SIZE.collapsed : width;
  const [initial] = useState(target);
  const { rootRef, pixels, remember } = useHeldWidth(controller, collapsed, target);

  return (
    <Resizable
      ref={rootRef}
      controller={controller}
      className="h-full min-w-0 flex-1"
      onTransitionEnd={(event: React.TransitionEvent<HTMLElement>) => {
        if (event.propertyName === "flex-basis") delete event.currentTarget.dataset.animate;
      }}
      onLayoutChange={(layout, details) => {
        if (details.reason !== "drag" || !rootRef.current?.clientWidth) return;
        const snapped = pixels(layout[0]) < (SIDEBAR_SIZE.collapsed + SIDEBAR_SIZE.min) / 2;
        if (snapped !== collapsed) onLayout({ collapsed: snapped });
      }}
      onLayoutCommit={(layout, details) => {
        if (!PEOPLE_REASONS.has(details.reason)) return;
        const size = Math.round(pixels(layout[0]));
        if (size < SIDEBAR_SIZE.min - 1) onLayout({ collapsed: true });
        else if (details.reason === "collapse") onLayout({ collapsed: false });
        else {
          remember(size);
          onLayout({ collapsed: false, width: size });
        }
      }}
    >
      <ResizablePanel
        id="sidebar"
        defaultSize={`${initial}px`}
        minSize={`${SIDEBAR_SIZE.min}px`}
        maxSize={`${SIDEBAR_SIZE.max}px`}
        collapsible
        collapsedSize={`${SIDEBAR_SIZE.collapsed}px`}
        inert={inert}
        className={cn("h-full overflow-hidden max-lg:hidden", SPRING)}
      >
        {sidebar}
      </ResizablePanel>
      <ResizableHandle
        aria-label={handleLabel}
        className="relative z-20 w-0 outline-none after:pointer-events-none after:absolute after:inset-y-0 after:-left-px after:w-0.5 after:transition-colors after:duration-300 focus-visible:after:bg-accent data-[dragging]:after:bg-accent data-[hovering]:after:bg-line-strong motion-reduce:after:transition-none max-lg:hidden pointer-coarse:hidden"
      />
      <ResizablePanel
        id="content"
        inert={inert}
        className={cn("flex h-full min-w-0 flex-col overflow-hidden", SPRING)}
      >
        {children}
      </ResizablePanel>
    </Resizable>
  );
}
