import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { BrandMark } from "@medias/ui/brand-mark";
import { Button } from "@medias/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@medias/ui/tooltip";
import { cn } from "@medias/ui/utils";
import { formatHotkey, hotkeys } from "@/lib/hotkeys";
import { useI18n } from "@/lib/i18n";
import { SidebarIcon, SidebarLabel } from "./sidebar-row";

export function SidebarBrandRow({
  collapsed,
  onToggle,
}: {
  collapsed: boolean;
  onToggle?: () => void;
}) {
  const { t } = useI18n();
  const toggleLabel = collapsed ? t("Expand sidebar") : t("Collapse sidebar");
  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose;
  return (
    <div className="relative flex h-topbar shrink-0 items-center px-3">
      <SidebarIcon>
        <BrandMark
          className={cn(
            "size-5.5 text-ink transition-[opacity,scale,rotate] duration-500 ease-(--ease-spring) motion-reduce:transition-none",
            collapsed && "scale-50 -rotate-90 opacity-0",
          )}
        />
      </SidebarIcon>
      <SidebarLabel collapsed={collapsed} className="text-(length:--font-size-ui) font-semibold">
        Medias
      </SidebarLabel>
      {onToggle && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="absolute right-4 size-8 text-ink-3 pointer-coarse:right-2.5 pointer-coarse:size-11"
              aria-label={toggleLabel}
              aria-expanded={!collapsed}
              onClick={onToggle}
            >
              <ToggleIcon className="size-4" aria-hidden="true" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side={collapsed ? "right" : "bottom"}>
            {`${toggleLabel} (${formatHotkey(hotkeys.sidebar)})`}
          </TooltipContent>
        </Tooltip>
      )}
    </div>
  );
}
