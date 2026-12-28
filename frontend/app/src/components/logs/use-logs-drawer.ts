import { useCallback, useEffect, useState } from "react";

import type { ActivityLogEntry } from "@/types";
import type { LogDrawerTab } from "./log-detail-drawer";

function isTypingTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      target.closest("input, textarea, select, [contenteditable='true']") !== null)
  );
}

function nextSteppedEntry(
  event: KeyboardEvent,
  entries: readonly ActivityLogEntry[],
  selected: ActivityLogEntry | null,
): ActivityLogEntry | null {
  if (
    !selected ||
    event.defaultPrevented ||
    event.metaKey ||
    event.ctrlKey ||
    event.altKey ||
    event.shiftKey
  ) {
    return null;
  }
  if (isTypingTarget(event.target) || (event.key !== "j" && event.key !== "k")) return null;
  const index = entries.findIndex((entry) => entry.id === selected.id);
  if (index < 0) return null;
  return entries[index + (event.key === "j" ? 1 : -1)] ?? null;
}

function scrollToEntry(id: string): void {
  for (const row of document.querySelectorAll<HTMLElement>("[data-log-row]")) {
    if (row.dataset.logId === id) {
      row.scrollIntoView?.({ block: "nearest" });
      return;
    }
  }
}

export function useLogsDrawer(entries: readonly ActivityLogEntry[]) {
  const [selectedEntry, setSelectedEntry] = useState<ActivityLogEntry | null>(null);
  const [drawerTab, setDrawerTab] = useState<LogDrawerTab>("overview");
  const openEntry = useCallback((entry: ActivityLogEntry) => {
    setSelectedEntry(entry);
    setDrawerTab("overview");
  }, []);
  const openTrace = useCallback((entry: ActivityLogEntry) => {
    setSelectedEntry(entry);
    setDrawerTab("trace");
  }, []);
  useEffect(() => {
    if (!selectedEntry) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const next = nextSteppedEntry(event, entries, selectedEntry);
      if (!next) return;
      event.preventDefault();
      setSelectedEntry(next);
      setDrawerTab("overview");
      scrollToEntry(next.id);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [entries, selectedEntry]);
  return {
    selectedEntry,
    drawerTab,
    openEntry,
    openTrace,
    setDrawerTab,
    closeDrawer: () => setSelectedEntry(null),
  };
}
