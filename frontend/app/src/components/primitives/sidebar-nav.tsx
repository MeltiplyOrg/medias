import { forwardRef, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { useRouter } from "@tanstack/react-router";
import {
  CircleHelp,
  ChevronsUpDown,
  LogOut,
  Monitor,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  Sun,
} from "lucide-react";
import { BrandMark } from "@medias/ui/brand-mark";
import { SidebarGlideHighlight } from "@medias/ui/sidebar-glide-highlight";
import { AvatarGenerated } from "@medias/ui/avatar";
import { Button, type ButtonProps } from "@medias/ui/button";
import { useWorkspaceSignOut } from "@/hooks/use-workspace-sign-out";
import { cn } from "@medias/ui/utils";
import { useWorkspace } from "@/context/workspace.context";
import { formatHotkey, hotkeys } from "@/lib/hotkeys";
import { useI18n } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { useFunctionalConsent } from "@/lib/use-cookie-consent";
import { reportFrontendError } from "@/lib/frontend-telemetry";
import {
  hasCookieConsent,
  readFunctionalStorage,
  subscribeCookieConsent,
  writeFunctionalStorage,
} from "@medias/ui/cookie-consent";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@medias/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@medias/ui/dropdown-menu";
import { workspaceNavItems, type WorkspaceView } from "@/lib/navigation";
import { WorkspaceSwitcher } from "@/components/layout/workspace-switcher";
import { RecoverableText } from "@/components/layout/recoverable-text";

const PRIMARY_NAV_ITEMS = workspaceNavItems("primary");
const UTILITY_NAV_ITEMS = workspaceNavItems("utility");
const sidebarCollapsedStorageKey = "medias.sidebar-collapsed";

const SidebarNavRow = forwardRef<
  HTMLButtonElement,
  ButtonProps & { collapsed?: boolean; active?: boolean; glideTarget?: boolean }
>(({ collapsed = false, active = false, glideTarget = true, title, className, ...props }, ref) => {
  const row = (
    <Button
      ref={ref}
      variant="ghost"
      data-sidebar-item={glideTarget ? "" : undefined}
      data-glide-ignore={glideTarget ? undefined : ""}
      className={cn(
        "relative z-10 h-control w-full justify-start gap-2.25 px-2 text-left text-(length:--font-size-ui) font-normal hover:bg-transparent",
        collapsed && "justify-center px-0",
        active &&
          "bg-surface font-medium text-ink shadow-btn hover:bg-surface dark:bg-hover-2 dark:shadow-none dark:hover:bg-hover-2",
        className,
      )}
      {...props}
    />
  );
  return title ? (
    <Tooltip>
      <TooltipTrigger asChild>{row}</TooltipTrigger>
      <TooltipContent side={collapsed ? "right" : "bottom"}>{title}</TooltipContent>
    </Tooltip>
  ) : (
    row
  );
});
SidebarNavRow.displayName = "SidebarNavRow";

export interface SidebarNavProps {
  currentView: WorkspaceView;
  onNavigate: (view: WorkspaceView, options?: { search?: string }) => void;
  className?: string;
  collapsible?: boolean;
  onSearch?: () => void;
}

const HEADING_CLASS =
  "mt-3.5 px-2 py-1.25 text-(length:--font-size-micro) font-semibold uppercase tracking-wide text-ink-3";

const ACCOUNT_THEMES = [
  { value: "light", icon: Sun },
  { value: "dark", icon: Moon },
  { value: "system", icon: Monitor },
] as const;

function AccountAvatar({
  seed,
  src,
  className,
}: {
  seed: string;
  src?: string | null;
  className?: string;
}) {
  return (
    <AvatarGenerated
      seed={seed}
      imageSrc={src}
      className={cn("size-6 shrink-0", className)}
      aria-hidden="true"
    />
  );
}

export function SidebarNav({
  currentView,
  onNavigate,
  className,
  collapsible = true,
  onSearch,
}: SidebarNavProps) {
  const { user, workspaceName, workspaces, selectedWorkspaceId, selectWorkspace } = useWorkspace();
  const { t } = useI18n();
  const { requestedTheme, setTheme } = useTheme();
  const functionalConsent = useFunctionalConsent();
  const [collapsedPreference, setCollapsedPreference] = useState(
    () => readFunctionalStorage(sidebarCollapsedStorageKey) === "true",
  );
  const collapsed = collapsible && collapsedPreference;
  const asideRef = useRef<HTMLElement | null>(null);
  const name = workspaceName ?? t("Medias Workspace");
  const handleSignOut = useWorkspaceSignOut();
  const router = useRouter();

  const collapsedPreferenceRef = useRef(collapsedPreference);
  useEffect(() => {
    collapsedPreferenceRef.current = collapsedPreference;
  }, [collapsedPreference]);

  useEffect(
    () =>
      subscribeCookieConsent(() => {
        if (!hasCookieConsent("functional")) return;
        if (readFunctionalStorage(sidebarCollapsedStorageKey) === "true") {
          setCollapsedPreference(true);
          return;
        }
        writeFunctionalStorage(
          sidebarCollapsedStorageKey,
          collapsedPreferenceRef.current ? "true" : null,
        );
      }),
    [],
  );

  const setCollapsed = (next: boolean) => {
    setCollapsedPreference(next);
    writeFunctionalStorage(sidebarCollapsedStorageKey, next ? "true" : null);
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
  return (
    <TooltipProvider>
      <aside
        ref={asideRef}
        className={cn(
          "relative flex h-full flex-col border-r border-line bg-canvas",
          !collapsible ? "w-full" : collapsed ? "w-sidebar-collapsed" : "w-sidebar",
          className,
        )}
        aria-label={t("Workspace navigation")}
      >
        <SidebarGlideHighlight containerRef={asideRef} snapThreshold={26} />
        <div
          className={cn("flex h-topbar shrink-0 items-center gap-2 px-3", !collapsible && "pr-12")}
        >
          <BrandMark className="size-5.5 shrink-0 text-ink" />
          {!collapsed && (
            <>
              <RecoverableText
                text={name}
                className="flex-1 text-(length:--font-size-ui) font-semibold"
              />
              {collapsible && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-6 shrink-0"
                  onClick={() => setCollapsed(true)}
                  aria-label={t("Collapse sidebar")}
                  title={t("Collapse sidebar")}
                >
                  <PanelLeftClose className="size-3.5" />
                </Button>
              )}
            </>
          )}
        </div>
        {workspaces.length > 1 && (
          <div className="shrink-0 px-2 pb-1">
            <WorkspaceSwitcher
              workspaces={workspaces}
              selectedWorkspaceId={selectedWorkspaceId}
              onSelect={selectWorkspace}
              collapsed={collapsed}
            />
          </div>
        )}
        {onSearch && (
          <div className="shrink-0 px-2 pb-1">
            <SidebarNavRow
              collapsed={collapsed}
              glideTarget={false}
              className="border border-line bg-inset text-ink-3 hover:bg-hover"
              onClick={onSearch}
              aria-label={t("Search and jump to")}
              title={collapsed ? t("Search and jump to") : undefined}
            >
              <Search className="size-4" />
              {!collapsed && (
                <>
                  <span className="min-w-0 flex-1 truncate">{t("Search or jump to…")}</span>
                  <kbd className="font-mono text-(length:--font-size-micro)">
                    {formatHotkey(hotkeys.commandMenu)}
                  </kbd>
                </>
              )}
            </SidebarNavRow>
          </div>
        )}
        <nav
          aria-label={t("Workspace")}
          className="hide-scrollbar min-h-0 flex-1 overflow-y-auto px-2 pb-3"
        >
          {collapsed && (
            <SidebarNavRow
              collapsed
              className="mb-1"
              onClick={() => setCollapsed(false)}
              aria-label={t("Expand sidebar")}
              title={t("Expand sidebar")}
            >
              <PanelLeftOpen className="size-4" />
            </SidebarNavRow>
          )}
          {!collapsed && <div className={HEADING_CLASS}>{t("Workspace")}</div>}
          {PRIMARY_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.id} className="relative">
                <SidebarNavRow
                  asChild
                  collapsed={collapsed}
                  active={currentView === item.id}
                  onClick={(event) => navigateFromLink(event, item.id)}
                  onMouseEnter={() => preloadRoute(item.path)}
                  onFocus={() => preloadRoute(item.path)}
                  onPointerDown={() => preloadRoute(item.path)}
                  aria-current={currentView === item.id ? "page" : undefined}
                  aria-label={t(item.label)}
                  title={collapsed ? t(item.label) : undefined}
                >
                  <a href={item.path}>
                    <Icon className="size-4" />
                    {!collapsed && <span>{t(item.label)}</span>}
                  </a>
                </SidebarNavRow>
              </div>
            );
          })}
        </nav>
        <div className="shrink-0 border-t border-line px-2 py-2">
          <SidebarNavRow asChild collapsed={collapsed}>
            <a
              href="https://meltiply.com/medias/docs"
              target="_blank"
              rel="noreferrer"
              data-theme-link
              aria-label={`${t("Help and resources")} (${t("opens in a new tab")})`}
              title={
                collapsed ? `${t("Help and resources")} (${t("opens in a new tab")})` : undefined
              }
            >
              <CircleHelp className="size-4" />
              {!collapsed && t("Help and resources")}
            </a>
          </SidebarNavRow>
          {UTILITY_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <SidebarNavRow
                asChild
                key={item.id}
                collapsed={collapsed}
                active={currentView === item.id}
                onClick={(event) => navigateFromLink(event, item.id)}
                onMouseEnter={() => preloadRoute(item.path)}
                onFocus={() => preloadRoute(item.path)}
                aria-label={t(item.label)}
                aria-current={currentView === item.id ? "page" : undefined}
                title={collapsed ? t(item.label) : undefined}
              >
                <a href={item.path}>
                  <Icon className="size-4" />
                  {!collapsed && t(item.label)}
                </a>
              </SidebarNavRow>
            );
          })}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <SidebarNavRow
                collapsed={collapsed}
                glideTarget={false}
                className="h-9"
                aria-label={t("Account menu")}
                title={collapsed ? t("Account menu") : undefined}
              >
                <span className="flex size-4 shrink-0 items-center justify-center">
                  <AccountAvatar
                    seed={user?.email ?? user?.id ?? user?.name ?? "medias-user"}
                    src={user?.avatarUrl}
                  />
                </span>
                {!collapsed && (
                  <>
                    <span className="min-w-0 flex-1 truncate font-medium text-ink">
                      {user?.name || t("Creator")}
                    </span>
                    <ChevronsUpDown className="size-3.25 shrink-0 text-ink-3" />
                  </>
                )}
              </SidebarNavRow>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              side="top"
              align="start"
              sideOffset={8}
              highlight={false}
              className="w-65"
              aria-label={t("Account menu")}
            >
              <div className="flex min-w-0 items-center gap-2.5 px-2 pb-2.5 pt-2">
                <AccountAvatar
                  seed={user?.email ?? user?.id ?? user?.name ?? "medias-user"}
                  src={user?.avatarUrl}
                  className="size-8"
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-(length:--font-size-ui) font-semibold">
                    {user?.name || t("Creator")}
                  </div>
                  <div className="truncate text-xs text-ink-3">{user?.email}</div>
                </div>
              </div>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() => onNavigate("settings", { search: "section=account" })}
              >
                <Settings className="size-3.75" />
                {t("Account settings")}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>{t("Theme")}</DropdownMenuLabel>
              <DropdownMenuRadioGroup
                variant="segment"
                value={requestedTheme}
                onValueChange={(value) => {
                  const theme = ACCOUNT_THEMES.find((option) => option.value === value);
                  if (theme) setTheme(theme.value);
                }}
                aria-label={t("Theme")}
                className="mx-1.5 mb-1.5 flex"
              >
                {ACCOUNT_THEMES.map(({ value, icon: Icon }) => (
                  <DropdownMenuRadioItem key={value} value={value} variant="segment">
                    <Icon className="size-3.25" aria-hidden="true" />
                    {value === "light" ? t("Light") : value === "dark" ? t("Dark") : t("System")}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
              {functionalConsent !== true && (
                <p className="mx-2 mb-2 text-xs leading-relaxed text-ink-3">
                  {t(
                    "Theme changes apply immediately. Saving your preference across visits requires functional cookie consent.",
                  )}
                </p>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => void handleSignOut()}>
                <LogOut className="size-3.75" />
                {t("Sign out")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </aside>
    </TooltipProvider>
  );
}
