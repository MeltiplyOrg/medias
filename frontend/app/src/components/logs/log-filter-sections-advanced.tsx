import { useState } from "react";
import { Check } from "lucide-react";
import { Button } from "@medias/ui/button";
import { Input } from "@medias/ui/input";
import { cn } from "@medias/ui/utils";

import { useI18n } from "@/lib/i18n";
import { CheckChip, ChoiceChip, FilterSection } from "./log-filter-controls";
import { LOG_MIN_DURATIONS, LOG_SOURCES, logSourceLabel, type LogFilters } from "./log-filters";

type UpdateFilters = (partial: Partial<LogFilters>) => void;

function ExactHttpStatusField({
  httpStatus,
  onChange,
}: {
  httpStatus: string | null;
  onChange: (value: string | null) => void;
}) {
  const { t } = useI18n();
  const [draft, setDraft] = useState(
    httpStatus !== null && /^\d{3}$/.test(httpStatus) ? httpStatus : "",
  );
  const update = (raw: string) => {
    const digits = raw.replace(/\D/g, "").slice(0, 3);
    setDraft(digits);
    if (digits === "") {
      if (httpStatus !== null && /^\d{3}$/.test(httpStatus)) onChange(null);
      return;
    }
    if (/^[1-5]\d{2}$/.test(digits)) onChange(digits);
  };
  return (
    <Input
      value={draft}
      onChange={(event) => update(event.target.value)}
      onBlur={() => {
        if (!/^[1-5]\d{2}$/.test(draft)) setDraft("");
      }}
      inputMode="numeric"
      placeholder={t("Exact status code")}
      aria-label={t("Exact status code")}
      className="h-8 max-w-40 font-mono text-xs"
    />
  );
}

export function HttpStatusSection({
  filters,
  update,
}: {
  filters: LogFilters;
  update: UpdateFilters;
}) {
  const { t } = useI18n();
  return (
    <FilterSection label={t("HTTP Status")}>
      <div className="flex flex-wrap gap-1.5">
        {(["2xx", "3xx", "4xx", "5xx"] as const).map((value) => (
          <ChoiceChip
            key={value}
            selected={filters.httpStatus === value}
            onClick={() => update({ httpStatus: filters.httpStatus === value ? null : value })}
          >
            <span className="font-mono">{value}</span>
          </ChoiceChip>
        ))}
      </div>
      <ExactHttpStatusField
        key={filters.httpStatus ?? "any"}
        httpStatus={filters.httpStatus}
        onChange={(httpStatus) => update({ httpStatus })}
      />
    </FilterSection>
  );
}

function TextCommitField({
  label,
  placeholder,
  initialValue,
  onCommit,
}: {
  label: string;
  placeholder: string;
  initialValue: string;
  onCommit: (value: string | null) => void;
}) {
  const commit = (raw: string) => {
    const value = raw.trim();
    onCommit(value ? value : null);
  };
  return (
    <Input
      defaultValue={initialValue}
      onBlur={(event) => commit(event.currentTarget.value)}
      onKeyDown={(event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        commit(event.currentTarget.value);
      }}
      placeholder={placeholder}
      aria-label={label}
      className="h-8 font-mono text-xs"
    />
  );
}

export function RouteActionSection({
  filters,
  update,
}: {
  filters: LogFilters;
  update: UpdateFilters;
}) {
  const { t } = useI18n();
  return (
    <div className="grid grid-cols-2 gap-2">
      <FilterSection label={t("Route")}>
        <TextCommitField
          key={`route-${filters.route ?? ""}`}
          label={t("Route")}
          placeholder={"/api/v1/posts"}
          initialValue={filters.route ?? ""}
          onCommit={(route) => update({ route })}
        />
      </FilterSection>
      <FilterSection label={t("Action")}>
        <TextCommitField
          key={`action-${filters.action ?? ""}`}
          label={t("Action")}
          placeholder={"distribution.publish"}
          initialValue={filters.action ?? ""}
          onCommit={(action) => update({ action })}
        />
      </FilterSection>
    </div>
  );
}

function ApiKeyChoice({
  selected,
  onSelect,
  children,
}: {
  selected: boolean;
  onSelect: () => void;
  children: React.ReactNode;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        "h-auto min-h-0 w-full justify-start gap-1.5 rounded-xs px-2 py-1 text-left text-xs font-normal hover:bg-hover",
        selected ? "bg-accent-tint text-accent-ink" : "text-ink-2",
      )}
    >
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {selected && <Check className="size-3.5 shrink-0" />}
    </Button>
  );
}

export function ApiKeySection({
  filters,
  apiKeys,
  loading,
  update,
}: {
  filters: LogFilters;
  apiKeys: readonly { id: string; name: string }[];
  loading: boolean;
  update: UpdateFilters;
}) {
  const { t } = useI18n();
  return (
    <FilterSection label={t("API Key")}>
      {loading ? (
        <p className="text-xs text-ink-3">{t("Loading API keys…")}</p>
      ) : (
        <div
          role="group"
          aria-label={t("API Key")}
          className="max-h-32 space-y-0.5 overflow-y-auto overscroll-contain rounded-control border border-line p-1"
        >
          <ApiKeyChoice
            selected={filters.apiKeyId === null}
            onSelect={() => update({ apiKeyId: null })}
          >
            {t("Any API key")}
          </ApiKeyChoice>
          {apiKeys.map((key) => (
            <ApiKeyChoice
              key={key.id}
              selected={filters.apiKeyId === key.id}
              onSelect={() => update({ apiKeyId: filters.apiKeyId === key.id ? null : key.id })}
            >
              {key.name}
            </ApiKeyChoice>
          ))}
        </div>
      )}
    </FilterSection>
  );
}

export function SourceSection({ filters, update }: { filters: LogFilters; update: UpdateFilters }) {
  const { t } = useI18n();
  return (
    <FilterSection label={t("Source")}>
      <div className="flex flex-wrap gap-1.5">
        {LOG_SOURCES.map((source) => (
          <CheckChip
            key={source}
            checked={filters.sources.includes(source)}
            onChange={() =>
              update({
                sources: filters.sources.includes(source)
                  ? filters.sources.filter((entry) => entry !== source)
                  : [...filters.sources, source],
              })
            }
          >
            {logSourceLabel(source, t)}
          </CheckChip>
        ))}
      </div>
    </FilterSection>
  );
}

function minDurationLabel(duration: number, t: (message: string) => string): string {
  if (duration === 250) return t("≥ 250 ms");
  if (duration === 500) return t("≥ 500 ms");
  if (duration === 1_000) return t("≥ 1 s");
  return t("≥ 3 s");
}

export function MinDurationSection({
  filters,
  update,
}: {
  filters: LogFilters;
  update: UpdateFilters;
}) {
  const { t } = useI18n();
  return (
    <FilterSection label={t("Minimum Duration")}>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("Minimum Duration")}>
        <ChoiceChip
          selected={filters.minDurationMs === null}
          onClick={() => update({ minDurationMs: null })}
        >
          {t("Any")}
        </ChoiceChip>
        {LOG_MIN_DURATIONS.map((duration) => (
          <ChoiceChip
            key={duration}
            selected={filters.minDurationMs === duration}
            onClick={() =>
              update({ minDurationMs: filters.minDurationMs === duration ? null : duration })
            }
          >
            {minDurationLabel(duration, t)}
          </ChoiceChip>
        ))}
      </div>
    </FilterSection>
  );
}

export function ErrorCodeSection({
  filters,
  update,
}: {
  filters: LogFilters;
  update: UpdateFilters;
}) {
  const { t } = useI18n();
  return (
    <FilterSection label={t("Error Code")}>
      <TextCommitField
        key={`error-${filters.errorCode ?? ""}`}
        label={t("Error Code")}
        placeholder={"provider_error"}
        initialValue={filters.errorCode ?? ""}
        onCommit={(errorCode) => update({ errorCode })}
      />
    </FilterSection>
  );
}
