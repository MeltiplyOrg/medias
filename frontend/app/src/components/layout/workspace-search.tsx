import { useRef, useState, type RefObject } from "react";
import { LayoutGrid } from "lucide-react";
import {
  CommandMenu,
  CommandMenuBody,
  CommandMenuField,
  CommandMenuGroup,
  CommandMenuItem,
} from "@medias/ui/command";
import {
  CenterDialog,
  CenterDialogClose,
  CenterDialogContent,
  CenterDialogDescription,
  CenterDialogTitle,
} from "@medias/ui/center-dialog";
import { permittedNavItems, WORKSPACE_NAV_ITEMS, type WorkspaceView } from "@/lib/navigation";
import { useWorkspace } from "@/context/workspace.context";
import { useI18n } from "@/lib/i18n";

export function WorkspaceSearch({
  open,
  onOpenChange,
  onNavigate,
  fallbackFocusRef,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNavigate: (view: WorkspaceView, options?: { search?: string }) => void;
  fallbackFocusRef?: RefObject<HTMLElement | null>;
}) {
  const { brandProfiles, setSelectedBrandProfileId, canReadLogs, canManageApiKeys } =
    useWorkspace();
  const { t } = useI18n();
  const [query, setQuery] = useState("");
  const returnFocus = useRef<HTMLElement | null>(null);

  const changeOpen = (next: boolean) => {
    onOpenChange(next);
    if (!next) setQuery("");
  };

  const run = (value: string) => {
    const destination = WORKSPACE_NAV_ITEMS.find((item) => item.id === value);
    if (destination) onNavigate(destination.id);
    else setSelectedBrandProfileId(value);
    changeOpen(false);
  };

  return (
    <CenterDialog open={open} onOpenChange={changeOpen}>
      <CenterDialogContent
        close={false}
        placement="top"
        className="flex max-w-xl flex-col overflow-hidden p-2 sm:p-2"
        aria-describedby="workspace-search-description"
        onOpenAutoFocus={() => {
          const opener = document.activeElement;
          returnFocus.current =
            opener instanceof HTMLElement && opener !== document.body
              ? opener
              : (fallbackFocusRef?.current ?? null);
        }}
        onCloseAutoFocus={(event) => {
          const target = returnFocus.current?.isConnected
            ? returnFocus.current
            : fallbackFocusRef?.current;
          if (!target?.isConnected) return;
          event.preventDefault();
          target.focus();
        }}
      >
        <CenterDialogTitle className="sr-only">{t("Search and jump to")}</CenterDialogTitle>
        <CenterDialogDescription id="workspace-search-description" className="sr-only">
          {t(
            "Find workspace pages and Brand Profiles. Search posts and channels from their page toolbar.",
          )}
        </CenterDialogDescription>
        <CommandMenu query={query} onQueryChange={setQuery} onAction={run}>
          <CommandMenuField
            label={t("Search pages and Brand Profiles")}
            placeholder={t("Search pages and Brand Profiles…")}
          >
            <CenterDialogClose label={t("Close")} />
          </CommandMenuField>
          <CommandMenuBody
            label={t("Pages and Brand Profiles")}
            empty={t("No matching pages or Brand Profiles.")}
          >
            <CommandMenuGroup label={t("Workspace")}>
              {permittedNavItems(WORKSPACE_NAV_ITEMS, { canReadLogs, canManageApiKeys }).map(
                (item) => {
                  const Icon = item.icon;
                  return (
                    <CommandMenuItem
                      key={item.id}
                      value={item.id}
                      label={t(item.label)}
                      icon={<Icon className="size-4" />}
                    />
                  );
                },
              )}
            </CommandMenuGroup>
            <CommandMenuGroup label={t("Brand Profiles")}>
              {brandProfiles.map((profile) => (
                <CommandMenuItem
                  key={profile.id}
                  value={profile.id}
                  label={profile.name}
                  icon={<LayoutGrid className="size-4" />}
                />
              ))}
            </CommandMenuGroup>
          </CommandMenuBody>
        </CommandMenu>
      </CenterDialogContent>
    </CenterDialog>
  );
}
