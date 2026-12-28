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
    <div className="flex min-h-(--control-height-sm) min-w-0 flex-[1_1_8rem] flex-wrap items-center gap-1 rounded-control bg-inset pl-2 pr-0.5 focus-within:ring-2 focus-within:ring-ring pointer-coarse:min-h-11">
      <Search className="size-3 shrink-0 text-ink-3" aria-hidden="true" />
      {pills.map((pill) => (
        <span
          key={pill.key}
          className="inline-flex h-5 max-w-full items-center gap-0.5 rounded-chip bg-accent-tint pl-1.5 text-(length:--font-size-micro) font-medium text-accent-ink animate-in fade-in-0 zoom-in-95 motion-reduce:animate-none"
        >
          <span className="max-w-52 truncate" title={pill.title ?? pill.label}>
            {pill.label}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={pill.removeLabel ?? t("Remove filter {filter}", { filter: pill.label })}
            onClick={pill.remove}
            className="relative size-5 rounded-chip p-0 text-accent-ink hover:bg-accent/20 pointer-coarse:after:absolute pointer-coarse:after:-inset-3"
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
        className="h-6 min-w-24 flex-1 border-0 bg-transparent px-1 py-0 text-xs shadow-none focus-visible:ring-0"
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
          className="size-5.5 shrink-0 p-0 text-ink-3 pointer-coarse:min-w-11"
        >
          <X className="size-3" aria-hidden="true" />
        </Button>
      )}
    </div>
  );
}
