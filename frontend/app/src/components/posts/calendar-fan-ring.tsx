import { useEffect, useEffectEvent, useRef, type ReactNode, type RefObject } from "react";
import { AnimatePresence, domAnimation, LazyMotion } from "motion/react";
import { CenterDialog, CenterStageContent } from "@medias/ui/center-dialog";
import { Toolbar } from "@medias/ui/toolbar";
import { useI18n } from "@/lib/i18n";
import { CalendarFanCard } from "./calendar-fan-card";
import { fanPageSize, fanPlan, type FanOrigin } from "./calendar-fan-geometry";
import { CalendarFanHub } from "./calendar-fan-hub";
import type { PostRow } from "./types";
import {
  cardButtons,
  dismissesFan,
  tabIntoDrawer,
  useCloseOnScroll,
  useDrawerWidth,
  useFanClose,
  useFanKeys,
  useFanPaging,
  useViewportSize,
} from "./use-calendar-fan";

const HUB_WIDTH = 144;
const MIN_ROOM_BESIDE_DRAWER = 360;

export interface CalendarFanRingProps {
  dateKey: string;
  anchor: Element | null;
  rows: PostRow[];
  dateLabel: string;
  shortDateLabel: string;
  timeLabel: (date: string) => string;
  origin: FanOrigin;
  cellFace: ReactNode;
  viewingPostId: string | null;
  onClose: () => void;
  onCloseViewing?: () => void;
  onLanded: () => void;
  onViewDetails: (postId: string) => void;
  onShowPosts?: (postIds: string[]) => void;
  art?: ReadonlyMap<string, PostRow>;
}

function useCalendarFanLayout(
  { dateKey, anchor, rows, origin, viewingPostId, onClose }: CalendarFanRingProps,
  toolbarRef: RefObject<HTMLDivElement | null>,
) {
  const [width, height] = useViewportSize();
  const pageSize = fanPageSize({ width, height });
  const paging = useFanPaging(dateKey, rows.length, pageSize);
  const { closing, requestClose } = useFanClose(dateKey, onClose);
  const first = paging.page * pageSize;
  const visible = rows.slice(first, first + pageSize);
  const viewing = viewingPostId !== null;
  useCloseOnScroll(anchor, requestClose);
  const room = width - useDrawerWidth(viewing);
  const plan = fanPlan(
    origin,
    { width: room >= MIN_ROOM_BESIDE_DRAWER ? room : width, height },
    visible.length,
  );
  const onKeyDownCapture = useFanKeys({
    ...paging,
    toolbarRef,
    dateKey,
    count: visible.length,
    perRow: plan.perRow,
    viewing,
  });
  const shapeAt = (x: number, y: number, size: { width: number; height: number }, rotate = 0) => ({
    x: x - width / 2,
    y: y - height / 2,
    width: size.width,
    height: size.height,
    rotate,
  });
  const card = { width: plan.cardWidth, height: plan.cardHeight };
  const hubSize = { width: HUB_WIDTH, height: paging.pages > 1 ? 104 : 80 };
  return {
    ...paging,
    onKeyDownCapture,
    compact: width < 640,
    closing,
    requestClose,
    visible,
    viewing,
    range: { from: first + 1, to: first + visible.length, total: rows.length },
    targets: plan.slots.map((slot) => shapeAt(slot.x, slot.y, card, slot.rotate)),
    tucked: shapeAt(origin.x, origin.y, card),
    cell: shapeAt(origin.x, origin.y, origin),
    hub: shapeAt(plan.hub.x, plan.hub.y, hubSize),
  };
}

function useUnloadedPosts(visible: PostRow[], onShowPosts: CalendarFanRingProps["onShowPosts"]) {
  const unloaded = visible.flatMap((row) => (row.post === undefined ? [row.id] : []));
  const report = useEffectEvent(() => onShowPosts?.(unloaded));
  const key = unloaded.join(" ");
  useEffect(() => {
    report();
  }, [key]);
}

export function CalendarFanRing(props: CalendarFanRingProps) {
  const { dateKey, anchor, timeLabel, viewingPostId, onViewDetails } = props;
  const { t } = useI18n();
  const toolbarRef = useRef<HTMLDivElement>(null);
  const fan = useCalendarFanLayout(props, toolbarRef);
  useUnloadedPosts(fan.visible, props.onShowPosts);
  const closeRef = useRef<HTMLButtonElement>(null);
  return (
    <CenterDialog
      open
      modal={fan.viewing ? false : "trap-focus"}
      onOpenChange={(open, details) => {
        if (!open && !fan.viewing && dismissesFan(details, anchor)) fan.requestClose();
      }}
    >
      <CenterStageContent
        title={t("Posts for {date}", { date: props.dateLabel })}
        initialFocus={() => cardButtons(toolbarRef.current, 1)[0] ?? closeRef.current}
        finalFocus={() => anchor?.querySelector("button") ?? null}
        onKeyDown={fan.viewing ? tabIntoDrawer : undefined}
        className="pointer-events-none h-dvh w-screen overflow-hidden"
        backdropClassName="pointer-events-none bg-transparent backdrop-blur-none"
      >
        <LazyMotion features={domAnimation} strict>
          <Toolbar
            ref={toolbarRef}
            loop={false}
            aria-label={t("Posts")}
            className="col-start-1 row-start-1 grid size-full place-items-center"
            onKeyDownCapture={fan.onKeyDownCapture}
          >
            <AnimatePresence initial>
              {fan.visible.map((row, index) => (
                <CalendarFanCard
                  key={index}
                  row={row}
                  art={props.art?.get(row.id) ?? row}
                  time={timeLabel(row.date)}
                  target={fan.targets[index]}
                  tucked={fan.tucked}
                  direction={fan.direction}
                  delay={index * 0.018}
                  closing={fan.closing}
                  viewed={row.id === viewingPostId}
                  onSelect={() => onViewDetails(row.id)}
                />
              ))}
            </AnimatePresence>
          </Toolbar>
          <AnimatePresence initial onExitComplete={props.onLanded}>
            <CalendarFanHub
              key={dateKey}
              shape={fan.hub}
              cell={fan.cell}
              cellFace={props.cellFace}
              compact={fan.compact}
              closing={fan.closing}
              dateLabel={props.shortDateLabel}
              pager={{ page: fan.page, pages: fan.pages, range: fan.range, onTurn: fan.turn }}
              closeRef={closeRef}
              onClose={() => {
                if (fan.viewing) props.onCloseViewing?.();
                fan.requestClose();
              }}
            />
          </AnimatePresence>
        </LazyMotion>
      </CenterStageContent>
    </CenterDialog>
  );
}
