import { createPortal } from "react-dom";
import { Plus } from "lucide-react";
import { DynamicIsland, DynamicIslandLayer } from "@medias/ui/dynamic-island";
import { cn } from "@medias/ui/utils";
import { useI18n } from "@/lib/i18n";
import { IslandPagingContext, type IslandMode } from "./island-context";
import { IslandAction } from "./page-island";
import type { IslandPlacement } from "./use-island-host";

interface WorkspaceIslandProps {
  onCreatePost: () => void;
  canWriteContent: boolean;
  mode: IslandMode | null;
  placement: IslandPlacement;
  confirmSlotRef: (element: HTMLDivElement | null) => void;
  selectionSlotRef: (element: HTMLDivElement | null) => void;
  previewSlotRef: (element: HTMLDivElement | null) => void;
  pageSlotRef: (element: HTMLDivElement | null) => void;
  beforeSlotRef: (element: HTMLDivElement | null) => void;
  afterSlotRef: (element: HTMLDivElement | null) => void;
  inert: boolean;
  paging: boolean;
}

export function WorkspaceIsland({
  onCreatePost,
  canWriteContent,
  mode,
  placement,
  confirmSlotRef,
  selectionSlotRef,
  previewSlotRef,
  pageSlotRef,
  beforeSlotRef,
  afterSlotRef,
  inert,
  paging,
}: WorkspaceIslandProps) {
  const { t } = useI18n();
  if (!canWriteContent && !mode) return null;
  const paged = mode === null || mode === "page" || mode === "pager";

  return createPortal(
    <DynamicIsland
      contained={!paged}
      shift={placement.shift}
      inert={inert}
      elevated={mode === "preview" && placement.size === "compact"}
      modal={mode === "confirm"}
    >
      <div className="flex items-center justify-center">
        <div ref={beforeSlotRef} className={cn("flex empty:hidden", !paged && "hidden")} />
        <div
          className={cn(
            "relative",
            paged && paging && "has-[button]:border-x has-[button]:border-island-ink/20",
          )}
        >
          <DynamicIslandLayer active={mode === null || mode === "pager"} className="px-1.5 py-1">
            {canWriteContent && (
              <IslandPagingContext.Provider value={paging}>
                <IslandAction icon={Plus} label={t("Create post")} onClick={onCreatePost} />
              </IslandPagingContext.Provider>
            )}
          </DynamicIslandLayer>
          <DynamicIslandLayer active={mode === "page"}>
            <div ref={pageSlotRef} />
          </DynamicIslandLayer>
          <DynamicIslandLayer active={mode === "confirm"}>
            <div ref={confirmSlotRef} />
          </DynamicIslandLayer>
          <DynamicIslandLayer active={mode === "selection"}>
            <div ref={selectionSlotRef} />
          </DynamicIslandLayer>
          <DynamicIslandLayer active={mode === "preview"}>
            <div ref={previewSlotRef} />
          </DynamicIslandLayer>
        </div>
        <div ref={afterSlotRef} className={cn("flex empty:hidden", !paged && "hidden")} />
      </div>
    </DynamicIsland>,
    document.body,
  );
}
