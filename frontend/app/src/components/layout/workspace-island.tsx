import { Plus } from "lucide-react";
import { Button } from "@medias/ui/button";
import { DynamicIsland, DynamicIslandLayer, DynamicIslandMagnet } from "@medias/ui/dynamic-island";
import { ShaderOutline } from "@medias/ui/shader-outline";
import { useWorkspace } from "@/context/workspace.context";
import { useI18n } from "@/lib/i18n";

interface WorkspaceIslandProps {
  onCreatePost: () => void;
  claimed: boolean;
  slotRef: (element: HTMLDivElement | null) => void;
}

export function WorkspaceIsland({ onCreatePost, claimed, slotRef }: WorkspaceIslandProps) {
  const { canWriteContent } = useWorkspace();
  const { t } = useI18n();
  if (!canWriteContent && !claimed) return null;

  return (
    <DynamicIsland contained={claimed}>
      <DynamicIslandLayer active={!claimed} className="px-1.5 py-1">
        <DynamicIslandMagnet>
          <ShaderOutline>
            <Button
              variant="ghost"
              className="h-7 rounded-full bg-island-ink px-3 text-xs font-semibold text-island pointer-coarse:min-h-9 hover:bg-island-ink hover:text-island active:bg-island-ink"
              onClick={onCreatePost}
            >
              <Plus className="size-3.5" aria-hidden="true" />
              {t("Create post")}
            </Button>
          </ShaderOutline>
        </DynamicIslandMagnet>
      </DynamicIslandLayer>
      <DynamicIslandLayer active={claimed}>
        <div ref={slotRef} />
      </DynamicIslandLayer>
    </DynamicIsland>
  );
}
