import { createPortal } from "react-dom";
import { Plus } from "lucide-react";
import { DynamicIsland, DynamicIslandLayer } from "@medias/ui/dynamic-island";
import { useWorkspace } from "@/context/workspace.context";
import { useI18n } from "@/lib/i18n";
import type { IslandMode } from "./island-context";
import { IslandAction } from "./page-island";
import type { IslandPlacement } from "./use-island-host";

interface WorkspaceIslandProps {
  onCreatePost: () => void;
  mode: IslandMode | null;
  placement: IslandPlacement;
  confirmSlotRef: (element: HTMLDivElement | null) => void;
  selectionSlotRef: (element: HTMLDivElement | null) => void;
  previewSlotRef: (element: HTMLDivElement | null) => void;
  pageSlotRef: (element: HTMLDivElement | null) => void;
  inert: boolean;
}

export function WorkspaceIsland({
  onCreatePost,
  mode,
  placement,
  confirmSlotRef,
  selectionSlotRef,
  previewSlotRef,
  pageSlotRef,
  inert,
}: WorkspaceIslandProps) {
  const { canWriteContent } = useWorkspace();
  const { t } = useI18n();
  if (!canWriteContent && !mode) return null;

  return createPortal(
    <DynamicIsland
      contained={mode !== null && mode !== "page"}
      shift={placement.shift}
      inert={inert}
      elevated={mode === "preview" && placement.size === "compact"}
      modal={mode === "confirm"}
    >
      <DynamicIslandLayer active={mode === null} className="px-1.5 py-1">
        <IslandAction icon={Plus} label={t("Create post")} onClick={onCreatePost} />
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
    </DynamicIsland>,
    document.body,
  );
}
