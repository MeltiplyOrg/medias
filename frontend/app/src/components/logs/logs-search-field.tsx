import { useState } from "react";
import { Search, X } from "lucide-react";
import { Button } from "@medias/ui/button";
import { Input } from "@medias/ui/input";

import { useI18n } from "@/lib/i18n";
import type { FilterPill } from "./log-pills";

export function LogsSearchField({
  initialDraft,
  pills,
  hasQuery,
  onApply,
  onClearQuery,
}: {
  initialDraft: string;
  pills: readonly FilterPill[];
  hasQuery: boolean;
  onApply: (draft: string) => string;
  onClearQuery: () => void;
}) {
  const { t } = useI18n();
  const [draft, setDraft] = useState(initialDraft);
  return (
    <div className="flex min-h-(--control-height-sm) min-w-[240px] flex-[1_1_300px] flex-wrap items-center gap-1.5 rounded-control border border-line-strong bg-field px-2 py-1 focus-within:ring-2 focus-within:ring-ring">
      <Search className="size-3.5 shrink-0 text-ink-3" aria-hidden="true" />
      {pills.map((pill) => (
        <span
          key={pill.key}
          className="inline-flex max-w-full items-center gap-1 rounded-chip bg-accent-tint px-2 py-0.5 text-[11px] font-medium text-accent-ink"
        >
          <span className="max-w-48 truncate" title={pill.title ?? pill.label}>
            {pill.label}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t("Remove filter {filter}", { filter: pill.label })}
            onClick={pill.remove}
            className="size-4 rounded-full p-0 text-accent-ink hover:bg-accent/20"
          >
            <X className="size-3" aria-hidden="true" />
          </Button>
        </span>
      ))}
      <Input
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || event.key !== "Enter") return;
          event.preventDefault();
          setDraft(onApply(draft));
        }}
        aria-label={t("Search logs")}
        placeholder={t("Search logs… try status:failed or trace:abc12345")}
        className="h-6 min-w-28 flex-1 border-0 bg-transparent px-0 py-0 text-xs shadow-none focus-visible:ring-0"
      />
      {(draft.length > 0 || hasQuery) && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t("Clear search")}
          onClick={() => {
            setDraft("");
            onClearQuery();
          }}
          className="size-5 rounded-full p-0 text-ink-3 hover:bg-hover hover:text-ink"
        >
          <X className="size-3.5" aria-hidden="true" />
        </Button>
      )}
    </div>
  );
}
