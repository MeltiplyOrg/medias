import type React from "react";
import { useCallback, useMemo, useRef, useState } from "react";
import { ComposerHeaderContext } from "@/components/composer/composer-header-context";
import { DraftDirtyContext } from "@/components/composer/draft-dirty-context";
import { DrawerSectionActiveContext } from "@/components/layout/island-context";
import { IslandConfirm } from "@/components/layout/island-confirm";
import { useI18n } from "@/lib/i18n";
import { DynamicIslandSwap } from "@medias/ui/dynamic-island";
import { SideDialog } from "@medias/ui/side-dialog";
import { useLatchedValue } from "@medias/ui/use-latched-value";
import { useTravelDirection } from "./use-travel-direction";

export interface PostDrawerSurface {
  open: boolean;
  contentKey: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
  wide?: boolean;
  onClose: () => void;
  body: React.ReactNode;
}

export interface PostDetailDrawerSurface extends PostDrawerSurface {
  date: string;
}

export interface PostsDrawerProps {
  detail: PostDetailDrawerSurface | null;
  composer?: PostDrawerSurface | null;
}

type DrawerSection = "detail" | "composer" | null;

function TravellingTitle({ surface }: { surface: PostDetailDrawerSurface }) {
  const [direction] = useTravelDirection(surface.contentKey, surface.date);
  return (
    <DynamicIslandSwap id={surface.title} direction={direction}>
      <span className="line-clamp-2">{surface.title}</span>
    </DynamicIslandSwap>
  );
}

function DrawerSections({
  composer,
  detail,
  shown,
  composing,
  reportDirty,
  headerSlots,
}: PostsDrawerProps & {
  shown: DrawerSection;
  composing: boolean;
  reportDirty: (dirty: boolean) => void;
  headerSlots: { status: HTMLElement | null; action: HTMLElement | null };
}) {
  return (
    <>
      {composer && (composer.open || shown === "composer") && (
        <div
          key={composer.contentKey}
          data-side-dialog-section=""
          className={shown === "composer" ? "contents" : "hidden"}
          inert={shown !== "composer"}
        >
          <DrawerSectionActiveContext.Provider value={composing}>
            <DraftDirtyContext.Provider value={reportDirty}>
              <ComposerHeaderContext.Provider value={headerSlots}>
                {composer.body}
              </ComposerHeaderContext.Provider>
            </DraftDirtyContext.Provider>
          </DrawerSectionActiveContext.Provider>
        </div>
      )}
      {shown === "detail" && detail && (
        <div data-side-dialog-section="" className="contents">
          {detail.body}
        </div>
      )}
    </>
  );
}

export function PostsDrawer({ detail, composer }: PostsDrawerProps): React.ReactElement | null {
  const { t } = useI18n();
  const requested = detail?.open ? "detail" : composer?.open ? "composer" : null;
  const shown = useLatchedValue(requested);
  const surface = shown === "composer" ? (composer ?? null) : shown === "detail" ? detail : null;
  const draftDirty = useRef(false);
  const reportDirty = useCallback((dirty: boolean) => {
    draftDirty.current = dirty;
  }, []);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const [statusSlot, setStatusSlot] = useState<HTMLElement | null>(null);
  const [actionSlot, setActionSlot] = useState<HTMLElement | null>(null);
  const headerSlots = useMemo(
    () => ({ status: statusSlot, action: actionSlot }),
    [statusSlot, actionSlot],
  );
  if (!surface) return null;

  const requestClose = () => {
    if (shown === "composer" && draftDirty.current) setConfirmingDiscard(true);
    else surface.onClose();
  };

  return (
    <SideDialog
      open={requested !== null}
      onOpenChange={(open) => !open && requestClose()}
      title={shown === "detail" && detail ? <TravellingTitle surface={detail} /> : surface.title}
      description={surface.description}
      subtitle={shown === "composer" ? <div ref={setStatusSlot} /> : undefined}
      actions={
        shown === "composer" ? <div ref={setActionSlot} className="contents" /> : surface.actions
      }
      closeLabel={t("Close")}
      dismissOnEmptyPress
      className={surface.wide ? "sm:max-w-260" : undefined}
      bodyClassName={
        surface.wide
          ? "flex flex-col bg-canvas px-3 pt-0 pb-20 sm:px-4 sm:pt-0 sm:pb-20 xl:pb-4"
          : "bg-canvas px-3 pt-3 sm:px-4 sm:pt-4"
      }
    >
      <DrawerSections
        composer={composer}
        detail={detail}
        shown={shown}
        composing={requested === "composer"}
        reportDirty={reportDirty}
        headerSlots={headerSlots}
      />
      <IslandConfirm
        open={confirmingDiscard}
        title={t("Discard this post?")}
        description={t("What you wrote will be lost.")}
        cancelLabel={t("Keep editing")}
        confirmLabel={t("Discard")}
        onCancel={() => setConfirmingDiscard(false)}
        onConfirm={() => {
          setConfirmingDiscard(false);
          surface.onClose();
        }}
      />
    </SideDialog>
  );
}
