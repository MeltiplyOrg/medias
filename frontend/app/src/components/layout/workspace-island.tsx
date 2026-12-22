import { useEffect, useRef, useState, type ComponentType, type PointerEvent } from "react";
import { CalendarDays, FileText, Plus, Search, X } from "lucide-react";
import { Button } from "@medias/ui/button";
import {
  hasCookieConsent,
  readFunctionalStorage,
  subscribeCookieConsent,
  writeFunctionalStorage,
} from "@medias/ui/cookie-consent";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@medias/ui/dropdown-menu";
import {
  DynamicIsland,
  DynamicIslandHighlight,
  DynamicIslandItem,
  DynamicIslandLayer,
} from "@medias/ui/dynamic-island";
import { cn } from "@medias/ui/utils";
import { useWorkspace } from "@/context/workspace.context";
import { useI18n } from "@/lib/i18n";
import { workspaceNavItems, type WorkspaceView } from "@/lib/navigation";

const STORAGE_KEY = "medias.home-bar-pins";
const SLOT_COUNT = 4;
const NAV_ITEMS = [...workspaceNavItems("primary"), ...workspaceNavItems("utility")];

interface QuickAction {
  id: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  current: boolean;
  run: () => void;
}

type Pins = readonly (string | null)[];

const LONG_PRESS_MS = 500;

const EMPTY_PINS: Pins = Array.from({ length: SLOT_COUNT }, () => null);

function readPins(): Pins {
  const stored = readFunctionalStorage(STORAGE_KEY);
  if (!stored) return EMPTY_PINS;
  const ids = stored.split(",");
  return EMPTY_PINS.map((_, index) => ids[index] || null);
}

function usePins() {
  const [pins, setPins] = useState<Pins>(readPins);

  useEffect(
    () =>
      subscribeCookieConsent(() => {
        if (!hasCookieConsent("functional")) return;
        if (readFunctionalStorage(STORAGE_KEY)) setPins(readPins());
      }),
    [],
  );

  const setPin = (slot: number, id: string | null) => {
    const next = pins.map((pin, index) => (index === slot ? id : pin));
    setPins(next);
    writeFunctionalStorage(
      STORAGE_KEY,
      next.some(Boolean) ? next.map((pin) => pin ?? "").join(",") : null,
    );
  };

  return [pins, setPin] as const;
}

interface WorkspaceIslandProps {
  currentView: WorkspaceView;
  onNavigate: (view: WorkspaceView, options?: { search?: string }) => void;
  onSearch: () => void;
  onCreatePost: () => void;
  claimed: boolean;
  slotRef: (element: HTMLDivElement | null) => void;
}

export function WorkspaceIsland({
  currentView,
  onNavigate,
  onSearch,
  onCreatePost,
  claimed,
  slotRef,
}: WorkspaceIslandProps) {
  const { canWriteContent } = useWorkspace();
  const { t } = useI18n();
  const [pins, setPin] = usePins();
  const [editing, setEditing] = useState(false);
  const barRef = useRef<HTMLElement>(null);
  const pressTimer = useRef<number>(undefined);
  const longPressed = useRef(false);

  useEffect(() => {
    if (!editing) return;
    const dismiss = (event: Event) => {
      if (event instanceof KeyboardEvent) {
        if (event.key === "Escape") setEditing(false);
        return;
      }
      if (!barRef.current?.contains(event.target as Node)) setEditing(false);
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", dismiss);
    };
  }, [editing]);

  const actions: QuickAction[] = [
    ...NAV_ITEMS.map((item) => ({
      id: item.id,
      label: t(item.label),
      icon: item.icon,
      current: currentView === item.id,
      run: () => onNavigate(item.id),
    })),
    {
      id: "calendar",
      label: t("Calendar"),
      icon: CalendarDays,
      current: false,
      run: () => onNavigate("posts", { search: "view=calendar" }),
    },
    {
      id: "drafts",
      label: t("Drafts"),
      icon: FileText,
      current: false,
      run: () => onNavigate("posts", { search: "status=draft" }),
    },
    { id: "search", label: t("Search"), icon: Search, current: false, run: onSearch },
  ];
  const activeId = pins.find((pin) => pin !== null && pin === currentView) ?? null;
  const available = actions.filter((action) => !pins.includes(action.id));

  const startPress = (event: PointerEvent) => {
    longPressed.current = false;
    if (event.pointerType === "mouse") return;
    pressTimer.current = window.setTimeout(() => {
      longPressed.current = true;
      setEditing(true);
    }, LONG_PRESS_MS);
  };
  const endPress = () => window.clearTimeout(pressTimer.current);

  const slot = (index: number) => {
    const action = actions.find((candidate) => candidate.id === pins[index]);
    if (!action) {
      return (
        <DropdownMenu key={index}>
          <DropdownMenuTrigger asChild>
            <DynamicIslandItem
              icon={Plus}
              label={t("Pin a quick action")}
              className="text-ink-inverse/35"
            />
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="center">
            <DropdownMenuLabel>{t("Pin a quick action")}</DropdownMenuLabel>
            {available.map((option) => (
              <DropdownMenuItem key={option.id} onSelect={() => setPin(index, option.id)}>
                <option.icon className="size-4" />
                {option.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      );
    }
    return (
      <span
        key={index}
        className="group/slot relative flex select-none"
        onPointerDown={startPress}
        onPointerUp={endPress}
        onPointerLeave={endPress}
        onPointerCancel={endPress}
        onContextMenu={(event) => {
          event.preventDefault();
          setEditing(true);
        }}
        onClickCapture={(event) => {
          if (!longPressed.current) return;
          longPressed.current = false;
          event.preventDefault();
          event.stopPropagation();
        }}
      >
        <DynamicIslandItem
          icon={action.icon}
          label={action.label}
          current={action.current}
          onClick={() => {
            setEditing(false);
            action.run();
          }}
        />
        <Button
          variant="ghost"
          size="icon"
          className={cn(
            "invisible absolute -right-1 -top-1 size-3.5 rounded-full bg-ink-inverse text-ink opacity-0 transition-all hover:bg-ink-inverse hover:text-ink group-hover/slot:visible group-hover/slot:opacity-100 group-hover/slot:delay-700 group-has-focus-visible/slot:visible group-has-focus-visible/slot:opacity-100 pointer-coarse:min-h-3.5 pointer-coarse:min-w-3.5 motion-reduce:transition-none",
            editing && "visible opacity-100",
          )}
          aria-label={t("Unpin {name}", { name: action.label })}
          title={t("Unpin {name}", { name: action.label })}
          onClick={() => setPin(index, null)}
        >
          <X className="size-2.5" aria-hidden="true" />
        </Button>
      </span>
    );
  };

  return (
    <DynamicIsland>
      <DynamicIslandLayer active={!claimed}>
        <nav ref={barRef} aria-label={t("Quick actions")} className="px-1.5">
          <div className="relative flex items-center gap-0.5 py-1.5">
            <DynamicIslandHighlight activeKey={activeId} />
            {slot(0)}
            {slot(1)}
            <Button
              variant="ghost"
              size="icon"
              className="-my-0.5 mx-1 size-8 shrink-0 rounded-full bg-ink-inverse text-ink transition-transform hover:scale-105 hover:bg-ink-inverse hover:text-ink active:scale-95 active:bg-ink-inverse motion-reduce:transition-none motion-reduce:hover:scale-100"
              aria-label={t("Create post")}
              title={t("Create post")}
              disabled={!canWriteContent}
              onClick={onCreatePost}
            >
              <Plus className="size-4.5" aria-hidden="true" />
            </Button>
            {slot(2)}
            {slot(3)}
          </div>
        </nav>
      </DynamicIslandLayer>
      <DynamicIslandLayer active={claimed}>
        <div ref={slotRef} />
      </DynamicIslandLayer>
    </DynamicIsland>
  );
}
