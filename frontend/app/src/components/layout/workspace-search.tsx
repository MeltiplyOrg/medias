import { useEffect, useId, useRef, useState, type RefObject } from "react";
import { ArrowRight, LayoutGrid, Search } from "lucide-react";
import { Button } from "@medias/ui/button";
import { Input } from "@medias/ui/input";
import {
  CenterDialog,
  CenterDialogContent,
  CenterDialogDescription,
  CenterDialogTitle,
} from "@medias/ui/center-dialog";
import { WORKSPACE_NAV_ITEMS, type WorkspaceView } from "@/lib/navigation";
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
  const { brandProfiles, setSelectedBrandProfileId, canReadLogs } = useWorkspace();
  const { t } = useI18n();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const returnFocus = useRef<HTMLElement | null>(null);
  const listboxId = useId();
  const normalized = query.trim().toLocaleLowerCase();
  const destinations = WORKSPACE_NAV_ITEMS.filter(
    (item) =>
      (item.id !== "logs" || canReadLogs) && t(item.label).toLocaleLowerCase().includes(normalized),
  );
  const profiles = brandProfiles.filter((profile) =>
    profile.name.toLocaleLowerCase().includes(normalized),
  );
  // Options are numbered pages first, then Brand Profiles.
  const optionCount = destinations.length + profiles.length;
  const boundedActiveIndex = activeIndex < optionCount ? activeIndex : 0;
  const activeOptionId = optionCount > 0 ? `${listboxId}-option-${boundedActiveIndex}` : undefined;

  useEffect(() => {
    if (!open || !activeOptionId) return;
    document.getElementById(activeOptionId)?.scrollIntoView({ block: "nearest" });
  }, [activeOptionId, open]);

  const activateOption = (index: number) => {
    const destination = destinations[index];
    const profile = profiles[index - destinations.length];
    if (destination) onNavigate(destination.id);
    else if (profile) setSelectedBrandProfileId(profile.id);
    else return;
    onOpenChange(false);
    setQuery("");
    setActiveIndex(0);
  };

  const moveActive = (delta: number) => {
    if (optionCount === 0) return;
    setActiveIndex(
      (current) => ((current < optionCount ? current : 0) + delta + optionCount) % optionCount,
    );
  };

  return (
    <CenterDialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) {
          setQuery("");
          setActiveIndex(0);
        }
      }}
    >
      <CenterDialogContent
        closeLabel={t("Close")}
        className="flex max-w-xl flex-col gap-0 overflow-hidden p-0 sm:p-0"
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
        <div className="flex shrink-0 items-center gap-3 border-b border-line px-4 py-3 pr-14">
          <Search className="size-4 shrink-0 text-ink-3" />
          <Input
            aria-label={t("Search pages and Brand Profiles")}
            placeholder={t("Search pages and Brand Profiles…")}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === "ArrowDown") {
                event.preventDefault();
                moveActive(1);
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                moveActive(-1);
              } else if (event.key === "Enter") {
                event.preventDefault();
                activateOption(boundedActiveIndex);
              }
            }}
            role="combobox"
            aria-autocomplete="list"
            aria-expanded="true"
            aria-controls={listboxId}
            aria-activedescendant={activeOptionId}
            className="border-0 bg-transparent px-2 shadow-none"
          />
        </div>
        <div
          id={listboxId}
          role="listbox"
          aria-label={t("Pages and Brand Profiles")}
          className="min-h-0 max-h-[55dvh] overflow-y-auto p-2"
          data-lenis-prevent
        >
          {destinations.length > 0 && (
            <div role="group" aria-labelledby="workspace-search-pages">
              <h2
                id="workspace-search-pages"
                className="px-2 pb-1 pt-2 text-(length:--font-size-micro) font-medium text-ink-3"
              >
                {t("Workspace")}
              </h2>
              {destinations.map((item, index) => {
                const Icon = item.icon;
                return (
                  <Button
                    key={item.id}
                    id={`${listboxId}-option-${index}`}
                    role="option"
                    aria-selected={index === boundedActiveIndex}
                    variant="ghost"
                    className="h-10 w-full justify-start text-(length:--font-size-ui) aria-selected:bg-hover aria-selected:text-ink"
                    tabIndex={-1}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => activateOption(index)}
                  >
                    <Icon className="size-4" />
                    {t(item.label)}
                    <ArrowRight className="ml-auto size-3.5 text-ink-3" />
                  </Button>
                );
              })}
            </div>
          )}
          {profiles.length > 0 && (
            <div role="group" aria-labelledby="workspace-search-profiles">
              <h2
                id="workspace-search-profiles"
                className="px-2 pb-1 pt-3 text-(length:--font-size-micro) font-medium text-ink-3"
              >
                {t("Brand Profiles")}
              </h2>
              {profiles.map((profile, position) => {
                const index = destinations.length + position;
                return (
                  <Button
                    key={profile.id}
                    id={`${listboxId}-option-${index}`}
                    role="option"
                    aria-selected={index === boundedActiveIndex}
                    variant="ghost"
                    className="h-auto min-h-10 w-full justify-start whitespace-normal py-2 text-left text-(length:--font-size-ui) aria-selected:bg-hover aria-selected:text-ink"
                    tabIndex={-1}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => activateOption(index)}
                  >
                    <LayoutGrid className="size-4 shrink-0" />
                    <span className="min-w-0 flex-1 wrap-anywhere">{profile.name}</span>
                  </Button>
                );
              })}
            </div>
          )}
        </div>
        {destinations.length === 0 && profiles.length === 0 && (
          <p
            role="status"
            className="px-3 py-10 text-center text-(length:--font-size-ui) text-ink-2"
          >
            {t("No matching pages or Brand Profiles.")}
          </p>
        )}
        <p className="shrink-0 border-t border-line bg-inset px-4 py-2 text-(length:--font-size-micro) text-ink-3">
          {t("Arrow keys to move · Enter to open · Esc to close")}
        </p>
      </CenterDialogContent>
    </CenterDialog>
  );
}
