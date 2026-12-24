import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ChevronRight, Menu, Search } from "lucide-react";
import { useWorkspace } from "@/context/workspace.context";
import { SidebarNav } from "@/components/primitives/sidebar-nav";
import { workspaceNavItem, type WorkspaceView, PROFILE_SCOPED_VIEWS } from "@/lib/navigation";
import { Button } from "@medias/ui/button";
import { BrandMark } from "@medias/ui/brand-mark";
import { SidebarSplit } from "@medias/ui/sidebar-split";
import { MeasuredSkeleton } from "@medias/ui/measured-skeleton";
import { MobileNavigationSidebar } from "./mobile-navigation-sidebar";
import { Toaster } from "@medias/ui/toast";
import { formatHotkey, hotkeys, useHotkey } from "@/lib/hotkeys";
import { useI18n } from "@/lib/i18n";
import { WorkspaceSearch } from "./workspace-search";
import { RecoverableText } from "./recoverable-text";
import { TopBarActionsContext } from "./top-bar-actions-context";
import { ComposeRequestContext, createComposeRequests } from "./compose-request-context";
import { WorkspaceIsland } from "./workspace-island";
import { IslandContext } from "./island-context";
import { BrandProfileCrumb } from "./brand-profile-crumb";
import { WorkspaceSwitcher } from "./workspace-switcher";
import { HelpMenu } from "./help-menu";
import { useIslandHost } from "./use-island-host";
import { useSidebarLayout } from "./use-sidebar-layout";

interface NavigationShellProps {
  currentView: WorkspaceView;
  onNavigate: (view: WorkspaceView, options?: { search?: string }) => void;
  children: ReactNode;
}

export function NavigationShell({ currentView, onNavigate, children }: NavigationShellProps) {
  const {
    workspaceName,
    workspaces,
    selectedWorkspaceId,
    selectWorkspace,
    isLoading: workspaceLoading,
  } = useWorkspace();
  const { t } = useI18n();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [actionsSlot, setActionsSlot] = useState<HTMLDivElement | null>(null);
  const mainRef = useRef<HTMLElement | null>(null);
  const sidebar = useSidebarLayout();
  const previousViewRef = useRef(currentView);
  const searchOpenerRef = useRef<HTMLElement | null>(null);
  const openSearch = (trigger: Element | null) => {
    searchOpenerRef.current =
      trigger instanceof HTMLElement && trigger !== document.body ? trigger : mainRef.current;
    setSearchOpen(true);
  };
  useHotkey(hotkeys.commandMenu, () => {
    if (searchOpen) setSearchOpen(false);
    else openSearch(document.activeElement);
  });
  const handleNavClick = (view: WorkspaceView, options?: { search?: string }) => {
    onNavigate(view, options);
    setMobileMenuOpen(false);
  };
  const pageTitle = t(workspaceNavItem(currentView).label);
  const [composeRequests] = useState(createComposeRequests);
  const { island, mode, placement, setConfirmSlot, setSelectionSlot, setPreviewSlot, setPageSlot } =
    useIslandHost(mainRef);
  const createPost = () => {
    composeRequests.request();
    if (currentView !== "posts") handleNavClick("posts");
  };

  useEffect(() => {
    document.title = `${pageTitle} — Medias`;
    if (previousViewRef.current === currentView) return;
    previousViewRef.current = currentView;
    mainRef.current?.focus({ preventScroll: true });
  }, [currentView, pageTitle]);

  useEffect(
    () => () => {
      document.title = "Medias";
    },
    [],
  );

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-page pt-(--safe-area-top) pr-(--safe-area-right) pl-(--safe-area-left) text-ink antialiased">
      <a
        href="#workspace-content"
        inert={mobileMenuOpen}
        className="sr-only z-50 rounded-control border border-accent bg-surface px-3 py-2 focus:not-sr-only focus:fixed focus:left-3 focus:top-2"
      >
        {t("Skip to content")}
      </a>
      <SidebarSplit
        inert={mobileMenuOpen}
        collapsed={sidebar.collapsed}
        width={sidebar.width}
        onLayout={sidebar.apply}
        handleLabel={t("Resize sidebar")}
        sidebar={
          <SidebarNav
            currentView={currentView}
            onNavigate={handleNavClick}
            onSearch={openSearch}
            collapsed={sidebar.collapsed}
            onToggleCollapsed={sidebar.toggle}
          />
        }
      >
        <header className="flex h-13 shrink-0 items-center gap-2 border-b border-line bg-surface px-3 sm:h-topbar sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              className="shrink-0 lg:hidden"
              onClick={() => setMobileMenuOpen(true)}
              aria-label={t("Open navigation menu")}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-navigation"
              aria-haspopup="dialog"
            >
              <Menu className="size-4" />
            </Button>
            <BrandMark className="hidden size-5 shrink-0 sm:block lg:hidden" />
            <nav aria-label={t("Breadcrumb")} className="flex min-w-0 items-center gap-2 text-base">
              <div className="hidden truncate text-ink-2 sm:block">
                {workspaceLoading ? (
                  <MeasuredSkeleton
                    announce={false}
                    label={t("Loading…")}
                    sample={<span>{t("Workspace")}</span>}
                  />
                ) : workspaces.length > 1 ? (
                  <WorkspaceSwitcher
                    workspaces={workspaces}
                    selectedWorkspaceId={selectedWorkspaceId}
                    onSelect={selectWorkspace}
                  />
                ) : (
                  <RecoverableText text={workspaceName ?? t("Workspace")} className="max-w-full" />
                )}
              </div>
              <ChevronRight className="hidden size-4 shrink-0 text-ink-3 sm:block" />
              {PROFILE_SCOPED_VIEWS.has(currentView) && !workspaceLoading && (
                <>
                  <BrandProfileCrumb />
                  <ChevronRight className="size-4 shrink-0 text-ink-3" />
                </>
              )}
              <span className="shrink-0 truncate font-semibold">{pageTitle}</span>
            </nav>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="shrink-0 border-transparent bg-inset font-normal text-ink-3 shadow-none pointer-coarse:min-w-11 lg:hidden"
            onClick={(event) => openSearch(event.currentTarget)}
            aria-label={t("Search and jump to")}
          >
            <Search className="size-3.5" />
            <span className="hidden sm:inline">{t("Search or jump to…")}</span>
            <kbd className="ml-3 hidden font-mono text-(length:--font-size-micro) sm:inline">
              {formatHotkey(hotkeys.commandMenu)}
            </kbd>
          </Button>
          <div ref={setActionsSlot} className="flex items-center justify-end gap-2" />
          <HelpMenu />
        </header>

        <main
          ref={mainRef}
          id="workspace-content"
          aria-label={pageTitle}
          tabIndex={-1}
          className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-surface"
        >
          <div className="flex h-full min-h-0 w-full min-w-0 flex-col">
            <TopBarActionsContext.Provider value={actionsSlot}>
              <ComposeRequestContext.Provider value={composeRequests}>
                <IslandContext.Provider value={island}>{children}</IslandContext.Provider>
              </ComposeRequestContext.Provider>
            </TopBarActionsContext.Provider>
          </div>
        </main>
      </SidebarSplit>
      <WorkspaceIsland
        mode={mode}
        placement={placement}
        confirmSlotRef={setConfirmSlot}
        selectionSlotRef={setSelectionSlot}
        previewSlotRef={setPreviewSlot}
        pageSlotRef={setPageSlot}
        onCreatePost={createPost}
        inert={mobileMenuOpen}
      />
      <MobileNavigationSidebar
        open={mobileMenuOpen}
        onOpenChange={setMobileMenuOpen}
        currentView={currentView}
        onNavigate={handleNavClick}
      />
      <WorkspaceSearch
        open={searchOpen}
        onOpenChange={setSearchOpen}
        onNavigate={handleNavClick}
        fallbackFocusRef={searchOpenerRef}
      />
      <Toaster labels={{ region: t("Notifications"), dismiss: t("Dismiss") }} />
    </div>
  );
}
