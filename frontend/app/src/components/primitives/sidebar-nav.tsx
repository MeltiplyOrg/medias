import { useId, useRef, type MouseEvent as ReactMouseEvent } from "react";
import { LazyMotion, domMax, m } from "motion/react";
import { useRouter } from "@tanstack/react-router";
import { PanelLeftClose, PanelLeftOpen, Search } from "lucide-react";
import { BrandMark } from "@medias/ui/brand-mark";
import { SidebarGlideHighlight } from "@medias/ui/sidebar-glide-highlight";
import { Button } from "@medias/ui/button";
import { cn } from "@medias/ui/utils";
import { useWorkspace } from "@/context/workspace.context";
import { formatHotkey, hotkeys, useHotkey } from "@/lib/hotkeys";
import { useI18n } from "@/lib/i18n";
import { useFunctionalPreference } from "@/lib/use-functional-preference";
import { reportFrontendError } from "@/lib/frontend-telemetry";
import { TooltipProvider } from "@medias/ui/tooltip";
import {
  PROFILE_SCOPED_VIEWS,
  SIDEBAR_SECTIONS,
  workspaceNavItem,
  workspaceNavItems,
  type WorkspaceView,
} from "@/lib/navigation";
import { WorkspaceSwitcher } from "@/components/layout/workspace-switcher";
import { SidebarBrandFolders } from "@/components/layout/sidebar-brand-folders";
import { SidebarAccountMenu } from "@/components/layout/sidebar-account-menu";
import {
  SidebarActivePill,
  SidebarIcon,
  SidebarLabel,
  SidebarRow,
  SidebarSection,
} from "@/components/layout/sidebar-row";

const UTILITY_NAV_ITEMS = workspaceNavItems("utility");
const COLLAPSED_KEY = "medias.sidebar-collapsed";
const CLOSED_SECTIONS_KEY = "medias.sidebar-closed";

export interface SidebarNavProps {
  currentView: WorkspaceView;
  onNavigate: (view: WorkspaceView, options?: { search?: string }) => void;
  onProfileSelected?: () => void;
  className?: string;
  collapsible?: boolean;
  onSearch?: (trigger: HTMLElement) => void;
}

export function SidebarNav({
  currentView,
  onNavigate,
  onProfileSelected,
  className,
  collapsible = true,
  onSearch,
}: SidebarNavProps) {
  const { workspaces, selectedWorkspaceId, selectWorkspace, setSelectedBrandProfileId } =
    useWorkspace();
  const { t } = useI18n();
  const [collapsedPreference, setCollapsedPreference] = useFunctionalPreference(COLLAPSED_KEY);
  const [closedPreference, setClosedPreference] = useFunctionalPreference(CLOSED_SECTIONS_KEY);
  const collapsed = collapsible && collapsedPreference === "true";
  const closed = new Set(closedPreference?.split(",") ?? []);
  const containerRef = useRef<HTMLElement | null>(null);
  const pillId = useId();
  const router = useRouter();

  const toggleCollapsed = () => setCollapsedPreference(collapsed ? null : "true");
  useHotkey(hotkeys.sidebar, () => {
    if (collapsible) toggleCollapsed();
  });
  const setOpen = (id: string, open: boolean) => {
    const next = new Set(closed);
    if (open) next.delete(id);
    else next.add(id);
    setClosedPreference(next.size > 0 ? [...next].join(",") : null);
  };

  const navigateFromLink = (event: ReactMouseEvent, view: WorkspaceView) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    onNavigate(view);
  };

  const preloadRoute = (path: `/${WorkspaceView}`) => {
    void router
      .preloadRoute({ to: path })
      .catch((cause: unknown) => reportFrontendError(cause, "route-preload"));
  };

  const selectProfile = (profileId: string | null) => {
    setSelectedBrandProfileId(profileId);
    if (!PROFILE_SCOPED_VIEWS.has(currentView)) onNavigate("posts");
    else onProfileSelected?.();
  };

  const navRow = (view: WorkspaceView) => {
    const item = workspaceNavItem(view);
    const Icon = item.icon;
    return (
      <SidebarRow
        asChild
        key={item.id}
        collapsed={collapsed}
        tip={t(item.label)}
        active={currentView === item.id}
        onClick={(event) => navigateFromLink(event, item.id)}
        onMouseEnter={() => preloadRoute(item.path)}
        onFocus={() => preloadRoute(item.path)}
        onPointerDown={() => preloadRoute(item.path)}
        aria-current={currentView === item.id ? "page" : undefined}
        aria-label={t(item.label)}
      >
        <a href={item.path}>
          {currentView === item.id && <SidebarActivePill layoutId={pillId} view={currentView} />}
          <SidebarIcon>
            <Icon className="size-4" />
          </SidebarIcon>
          <SidebarLabel collapsed={collapsed}>{t(item.label)}</SidebarLabel>
        </a>
      </SidebarRow>
    );
  };

  const toggleLabel = collapsed ? t("Expand sidebar") : t("Collapse sidebar");
  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose;

  return (
    <LazyMotion features={domMax} strict>
      <TooltipProvider delayDuration={150}>
        <aside
          ref={containerRef}
          className={cn(
            "relative flex h-full flex-col overflow-hidden bg-canvas transition-[width] duration-500 ease-(--ease-spring) motion-reduce:transition-none",
            !collapsible ? "w-full" : collapsed ? "w-sidebar-collapsed" : "w-sidebar",
            className,
          )}
          aria-label={t("Workspace navigation")}
        >
          <SidebarGlideHighlight containerRef={containerRef} snapThreshold={26} />
          <div className="flex h-topbar shrink-0 items-center px-3">
            <SidebarIcon>
              <BrandMark className="size-5.5 text-ink" />
            </SidebarIcon>
            <SidebarLabel
              collapsed={collapsed}
              className="text-(length:--font-size-ui) font-semibold"
            >
              Medias
            </SidebarLabel>
          </div>
          {!collapsible && workspaces.length > 1 && (
            <div className="flex shrink-0 px-3 pb-2">
              <WorkspaceSwitcher
                workspaces={workspaces}
                selectedWorkspaceId={selectedWorkspaceId}
                onSelect={selectWorkspace}
              />
            </div>
          )}
          {onSearch && (
            <div className="shrink-0 px-1.5">
              <SidebarRow
                collapsed={collapsed}
                tip={t("Search and jump to")}
                glide={false}
                className="bg-inset text-ink-3 hover:bg-hover-2"
                onClick={(event) => onSearch(event.currentTarget)}
                aria-label={t("Search and jump to")}
              >
                <SidebarIcon>
                  <Search className="size-4" />
                </SidebarIcon>
                <SidebarLabel collapsed={collapsed}>{t("Search or jump to…")}</SidebarLabel>
                <kbd
                  className={cn(
                    "mr-2 shrink-0 font-mono text-(length:--font-size-micro) transition-opacity motion-reduce:transition-none",
                    collapsed && "opacity-0",
                  )}
                >
                  {formatHotkey(hotkeys.commandMenu)}
                </kbd>
              </SidebarRow>
            </div>
          )}
          <m.nav
            layoutScroll
            aria-label={t("Workspace")}
            className="hide-scrollbar min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-1.5 pb-3"
          >
            {SIDEBAR_SECTIONS.map((section) => (
              <SidebarSection
                key={section.id}
                label={section.id === "content" ? t("Content") : t("Connections")}
                collapsed={collapsed}
                open={!closed.has(section.id)}
                onOpenChange={(open) => setOpen(section.id, open)}
              >
                {section.views.map(navRow)}
                {section.id === "connections" && (
                  <SidebarBrandFolders
                    collapsed={collapsed}
                    isOpen={(id) => !closed.has(id)}
                    onOpenChange={setOpen}
                    onSelect={selectProfile}
                    onOpenChannel={(id) => {
                      setSelectedBrandProfileId(id);
                      onNavigate("channels");
                    }}
                    onAddChannel={(id) => {
                      setSelectedBrandProfileId(id);
                      onNavigate("channels", { search: "tab=add" });
                    }}
                    onManage={() => onNavigate("channels", { search: "tab=profiles" })}
                  />
                )}
              </SidebarSection>
            ))}
          </m.nav>
          <div className="flex shrink-0 flex-col gap-0.5 px-1.5 py-2">
            {UTILITY_NAV_ITEMS.map((item) => navRow(item.id))}
            {collapsible && (
              <SidebarRow
                collapsed={collapsed}
                tip={`${toggleLabel} (${formatHotkey(hotkeys.sidebar)})`}
                onClick={toggleCollapsed}
                aria-label={toggleLabel}
                aria-expanded={!collapsed}
              >
                <SidebarIcon>
                  <ToggleIcon className="size-4" />
                </SidebarIcon>
                <SidebarLabel collapsed={collapsed}>{t("Collapse sidebar")}</SidebarLabel>
                <kbd
                  className={cn(
                    "mr-2 shrink-0 font-mono text-(length:--font-size-micro) text-ink-3 transition-opacity motion-reduce:transition-none",
                    collapsed && "opacity-0",
                  )}
                >
                  {formatHotkey(hotkeys.sidebar)}
                </kbd>
              </SidebarRow>
            )}
            <SidebarAccountMenu
              collapsed={collapsed}
              onOpenSettings={() => onNavigate("settings", { search: "section=account" })}
            />
          </div>
          {collapsible && (
            <Button
              variant="ghost"
              tabIndex={-1}
              aria-hidden="true"
              title={toggleLabel}
              onClick={toggleCollapsed}
              className="absolute inset-y-0 right-0 z-20 h-full min-h-0 w-1.5 cursor-col-resize rounded-none p-0 opacity-0 transition-opacity hover:bg-line-strong hover:opacity-100 motion-reduce:transition-none pointer-coarse:hidden"
            />
          )}
        </aside>
      </TooltipProvider>
    </LazyMotion>
  );
}
