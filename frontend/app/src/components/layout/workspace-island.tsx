import { createPortal } from "react-dom";
import { Plus } from "lucide-react";
import { Button } from "@medias/ui/button";
import { DynamicIsland, DynamicIslandLayer, DynamicIslandMagnet } from "@medias/ui/dynamic-island";
import { ShaderOutline } from "@medias/ui/shader-outline";
import { useWorkspace } from "@/context/workspace.context";
import { useI18n } from "@/lib/i18n";
import type { IslandMode } from "./island-context";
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
      contained={mode !== null}
      shift={placement.shift}
      inert={inert}
      elevated={mode === "preview" && placement.size === "compact"}
      modal={mode === "confirm"}
    >
      <DynamicIslandLayer active={mode === null} className="px-1.5 py-1">
        <DynamicIslandMagnet>
          <ShaderOutline>
            <Button
              variant="ghost"
              className="h-7 rounded-full bg-island-ink px-3 text-xs font-semibold text-island pointer-coarse:min-h-9 hover:bg-island-ink hover:text-island active:bg-island-ink"
              onClick={onCreatePost}
            >
              <span data-magnet-label="" className="inline-flex items-center gap-1.5">
                <Plus className="size-3.5" aria-hidden="true" />
                {t("Create post")}
              </span>
            </Button>
          </ShaderOutline>
        </DynamicIslandMagnet>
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
