import { ChevronDown, Folder, FolderOpen, Layers, Plus, Settings2 } from "lucide-react";
import { AvatarGenerated } from "@medias/ui/avatar";
import { Button } from "@medias/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@medias/ui/collapsible";
import { cn } from "@medias/ui/utils";
import { useWorkspace } from "@/context/workspace.context";
import { useI18n } from "@/lib/i18n";
import { SidebarIcon, SidebarLabel, SidebarRow } from "./sidebar-row";

const CHILD_ROW = "pl-5";

interface SidebarBrandFolderProps {
  collapsed: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (profileId: string | null) => void;
  onManage: () => void;
}

export function SidebarBrandFolder({
  collapsed,
  open,
  onOpenChange,
  onSelect,
  onManage,
}: SidebarBrandFolderProps) {
  const { brandProfiles, selectedBrandProfile, isAdmin } = useWorkspace();
  const { t } = useI18n();
  const selectedId = selectedBrandProfile?.id ?? null;
  const FolderIcon = open ? FolderOpen : Folder;
  const label = t("Brand Profiles");

  return (
    <Collapsible open={open} onOpenChange={onOpenChange}>
      <div>
        <div className="relative">
          <CollapsibleTrigger>
            <SidebarRow collapsed={collapsed} tip={label}>
              <SidebarIcon>
                <FolderIcon className="size-4" aria-hidden="true" />
              </SidebarIcon>
              <SidebarLabel collapsed={collapsed}>{label}</SidebarLabel>
              <ChevronDown
                aria-hidden="true"
                className={cn(
                  "mr-2.5 size-3 shrink-0 text-ink-3 transition duration-300 ease-(--ease-spring) motion-reduce:transition-none",
                  !open && "-rotate-90",
                  collapsed && "opacity-0",
                )}
              />
            </SidebarRow>
          </CollapsibleTrigger>
          {brandProfiles.length > 0 && (
            <Button
              variant="ghost"
              size="icon"
              data-glide-ignore=""
              inert={collapsed}
              onClick={onManage}
              aria-label={t("Manage Brand Profiles")}
              title={t("Manage Brand Profiles")}
              className={cn(
                "absolute top-1/2 right-7 z-20 size-6 -translate-y-1/2 text-ink-3 transition-opacity motion-reduce:transition-none",
                collapsed && "opacity-0",
              )}
            >
              <Settings2 className="size-3.5" aria-hidden="true" />
            </Button>
          )}
        </div>
        <CollapsibleContent>
          <div className="flex flex-col gap-0.5 pt-0.5">
            {brandProfiles.length > 0 && (
              <SidebarRow
                collapsed={collapsed}
                tip={t("All Brand Profiles")}
                aria-pressed={selectedId === null}
                onClick={() => onSelect(null)}
                className={cn(CHILD_ROW, selectedId === null && "font-medium text-ink")}
              >
                <SidebarIcon>
                  <span
                    className={cn(
                      "flex size-5 items-center justify-center rounded-full bg-surface",
                      selectedId === null && "ring-2 ring-accent",
                    )}
                  >
                    <Layers className="size-3" aria-hidden="true" />
                  </span>
                </SidebarIcon>
                <SidebarLabel collapsed={collapsed}>{t("All Brand Profiles")}</SidebarLabel>
              </SidebarRow>
            )}
            {brandProfiles.map((profile) => (
              <SidebarRow
                key={profile.id}
                collapsed={collapsed}
                tip={profile.name}
                aria-pressed={selectedId === profile.id}
                onClick={() => onSelect(profile.id)}
                className={cn(CHILD_ROW, selectedId === profile.id && "font-medium text-ink")}
              >
                <SidebarIcon>
                  <AvatarGenerated
                    seed={profile.name}
                    aria-hidden="true"
                    className={cn("size-5", selectedId === profile.id && "ring-2 ring-accent")}
                  />
                </SidebarIcon>
                <SidebarLabel collapsed={collapsed}>{profile.name}</SidebarLabel>
              </SidebarRow>
            ))}
            {brandProfiles.length === 0 && isAdmin && (
              <SidebarRow
                collapsed={collapsed}
                tip={t("Create Brand Profile")}
                onClick={onManage}
                className={CHILD_ROW}
              >
                <SidebarIcon>
                  <Plus className="size-4" aria-hidden="true" />
                </SidebarIcon>
                <SidebarLabel collapsed={collapsed}>{t("Create Brand Profile")}</SidebarLabel>
              </SidebarRow>
            )}
          </div>
        </CollapsibleContent>
      </div>
    </Collapsible>
  );
}
