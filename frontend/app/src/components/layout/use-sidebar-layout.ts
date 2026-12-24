import type { SidebarLayout } from "@medias/ui/sidebar-split";
import { useFunctionalPreference } from "@/lib/use-functional-preference";

export function useSidebarLayout() {
  const [collapsedPreference, setCollapsed] = useFunctionalPreference("medias.sidebar-collapsed");
  const [widthPreference, setWidth] = useFunctionalPreference("medias.sidebar-width");
  const collapsed = collapsedPreference === "true";
  return {
    collapsed,
    width: Number(widthPreference) || undefined,
    toggle: () => setCollapsed(collapsed ? null : "true"),
    apply: (layout: SidebarLayout) => {
      setCollapsed(layout.collapsed ? "true" : null);
      if (layout.width !== undefined) setWidth(String(layout.width));
    },
  };
}
