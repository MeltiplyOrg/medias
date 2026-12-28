import { useCallback, useMemo, type ComponentType } from "react";
import {
  CalendarClock,
  ChartColumn,
  KeyRound,
  PenSquare,
  ScrollText,
  Settings,
  Share2,
} from "lucide-react";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { Schema } from "effect";

const leadingSlashPattern = /^\//;

export type WorkspaceView =
  | "posts"
  | "analytics"
  | "api-keys"
  | "logs"
  | "channels"
  | "queues"
  | "settings";

export type WorkspaceNavPlacement = "primary" | "utility";

export interface WorkspaceNavItem {
  id: WorkspaceView;
  path: `/${WorkspaceView}`;
  label: string;
  icon: ComponentType<{ className?: string }>;
  placement: WorkspaceNavPlacement;
}

export const WORKSPACE_NAV_ITEMS: readonly WorkspaceNavItem[] = [
  {
    id: "posts",
    path: "/posts",
    label: "Posts",
    icon: PenSquare,
    placement: "primary",
  },
  {
    id: "analytics",
    path: "/analytics",
    label: "Analytics",
    icon: ChartColumn,
    placement: "primary",
  },
  {
    id: "channels",
    path: "/channels",
    label: "Channels",
    icon: Share2,
    placement: "primary",
  },
  {
    id: "queues",
    path: "/queues",
    label: "Queues",
    icon: CalendarClock,
    placement: "primary",
  },
  {
    id: "api-keys",
    path: "/api-keys",
    label: "API keys",
    icon: KeyRound,
    placement: "primary",
  },
  {
    id: "logs",
    path: "/logs",
    label: "Logs",
    icon: ScrollText,
    placement: "primary",
  },
  {
    id: "settings",
    path: "/settings",
    label: "Settings",
    icon: Settings,
    placement: "utility",
  },
];

export function workspaceNavItems(placement: WorkspaceNavPlacement): readonly WorkspaceNavItem[] {
  return WORKSPACE_NAV_ITEMS.filter((item) => item.placement === placement);
}

export const SIDEBAR_SECTIONS: readonly {
  id: "content" | "developer" | "connections";
  views: readonly WorkspaceView[];
}[] = [
  { id: "content", views: ["posts", "analytics", "queues"] },
  { id: "developer", views: ["api-keys", "logs"] },
  { id: "connections", views: ["channels"] },
];

export const PROFILE_SCOPED_VIEWS: ReadonlySet<WorkspaceView> = new Set([
  "posts",
  "analytics",
  "channels",
  "queues",
]);

export function permittedNavItems(
  items: readonly WorkspaceNavItem[],
  { canReadLogs, canManageApiKeys }: { canReadLogs: boolean; canManageApiKeys: boolean },
): readonly WorkspaceNavItem[] {
  const hidden: Partial<Record<WorkspaceView, boolean>> = {
    "api-keys": !canManageApiKeys,
    logs: !canReadLogs,
  };
  return items.filter((item) => !hidden[item.id]);
}

export function workspaceNavItem(view: WorkspaceView): WorkspaceNavItem {
  return WORKSPACE_NAV_ITEMS.find((item) => item.id === view) ?? WORKSPACE_NAV_ITEMS[0];
}

export function resolveWorkspaceView(pathname: string): WorkspaceView {
  const segment = pathname.replace(leadingSlashPattern, "").split("/")[0] ?? "";
  return WORKSPACE_NAV_ITEMS.find((item) => item.path === `/${segment}`)?.id ?? "posts";
}

export function workspaceViewPath(view: WorkspaceView): `/${WorkspaceView}` {
  return workspaceNavItem(view).path;
}

export function useWorkspaceNavigate(): (
  view: WorkspaceView,
  options?: { search?: string },
) => void {
  const navigate = useNavigate();
  return useCallback(
    (view, options) => {
      const search = options?.search ?? "";
      const query = !search || search.startsWith("?") ? search : `?${search}`;
      void navigate({ href: `${workspaceViewPath(view)}${query}` });
    },
    [navigate],
  );
}

export function sameOriginPath(requested: string | null): string | null {
  if (!requested?.startsWith("/")) return null;
  const base = "https://medias.invalid";
  if (!URL.canParse(requested, base)) return null;
  const url = new URL(requested, base);
  if (url.origin !== base || url.pathname.startsWith("//")) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}

export function usePathname(): string {
  return useLocation({ select: (location) => location.pathname });
}

function useCurrentSearchString(): string {
  return useLocation({ select: (location) => location.searchStr });
}

export type ParsedSearch = Record<string, Schema.MutableJson>;

const isSearchValue = Schema.is(Schema.MutableJson);

function searchParamValue(value: Schema.MutableJson): string {
  return Array.isArray(value) || Schema.is(Schema.Record(Schema.String, Schema.MutableJson))(value)
    ? JSON.stringify(value)
    : String(value);
}

export function searchParamsFromParsedSearch(search: ParsedSearch): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(search)) {
    if (Array.isArray(value)) {
      for (const item of value) params.append(key, searchParamValue(item));
    } else {
      params.append(key, searchParamValue(value));
    }
  }
  return params;
}

export function useRepeatedSearchParams(): URLSearchParams {
  const search = useLocation({ select: (location) => location.search });
  return useMemo(() => {
    const entries = Object.entries(search).flatMap((entry): [string, Schema.MutableJson][] => {
      const [key, value] = entry;
      return isSearchValue(value) ? [[key, value]] : [];
    });
    return searchParamsFromParsedSearch(Object.fromEntries(entries));
  }, [search]);
}

export function useSearchParams(): URLSearchParams {
  const search = useCurrentSearchString();
  return useMemo(() => new URLSearchParams(search), [search]);
}

export function useSearchParamsState(): readonly [
  URLSearchParams,
  (next: Record<string, string>, options?: { replace?: boolean }) => void,
] {
  const pathname = usePathname();
  const search = useCurrentSearchString();
  const navigate = useNavigate();
  const setSearchParams = useCallback(
    (next: Record<string, string>, options?: { replace?: boolean }) => {
      const params = new URLSearchParams(next).toString();
      void navigate({
        href: `${pathname}${params ? `?${params}` : ""}`,
        replace: options?.replace,
      });
    },
    [navigate, pathname],
  );
  return [useMemo(() => new URLSearchParams(search), [search]), setSearchParams];
}
