import { useId, type ReactNode } from "react";
import { ListFilter, RotateCcw, Search, X } from "lucide-react";
import { Button } from "@medias/ui/button";
import { Input } from "@medias/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@medias/ui/popover";
import { cn } from "@medias/ui/utils";
import { useI18n } from "@/lib/i18n";

export function TopToolbar({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      role="toolbar"
      className={cn(
        "relative flex min-h-11 shrink-0 flex-wrap items-center gap-1 border-b border-line px-4 py-2 sm:px-6",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function TopToolbarSearch({
  value,
  onChange,
  placeholder,
  id,
  ariaLabel,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  id?: string;
  ariaLabel?: string | null;
  className?: string;
}) {
  const { t } = useI18n();
  return (
    <div className={cn("relative w-full shrink-0 sm:w-50", className)}>
      <Search className="pointer-events-none absolute left-2 top-1/2 size-3 -translate-y-1/2 text-ink-3" />
      <Input
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel === undefined ? placeholder : (ariaLabel ?? undefined)}
        className="h-control-sm border-line pl-7 pr-7 text-xs"
      />
      {value && (
        <Button
          variant="ghost"
          size="icon"
          className="absolute right-0.5 top-1/2 size-5.5 -translate-y-1/2 pointer-coarse:min-w-11"
          onClick={() => onChange("")}
          aria-label={t("Clear search")}
        >
          <X className="size-3" />
        </Button>
      )}
    </div>
  );
}

export interface CollectionFilterField {
  id: string;
  label: string;
  control: ReactNode;
}

export function TopToolbarFilters({
  activeCount,
  fields,
  onClearAll,
  className,
  label,
  options,
}: {
  activeCount: number;
  fields: readonly CollectionFilterField[];
  onClearAll: () => void;
  className?: string;
  label?: string;
  options?: ReactNode;
}) {
  const { t } = useI18n();
  const triggerLabel = label ?? t("Filter");
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className={cn(
            "gap-1.5 text-xs font-normal text-ink-2 data-popup-open:bg-hover pointer-coarse:min-h-11 pointer-coarse:min-w-11",
            className,
          )}
        >
          <ListFilter className="size-3.5" aria-hidden="true" />
          {triggerLabel}
          {activeCount > 0 && (
            <span className="rounded-chip bg-accent-tint px-1 text-(length:--font-size-micro) text-accent-ink">
              {activeCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        aria-label={triggerLabel}
        data-lenis-prevent
        className="flex max-h-[min(36rem,70dvh)] w-96 flex-col overflow-y-auto p-0"
      >
        <TopToolbarSection
          title={t("Filter")}
          action={
            <Button
              variant="ghost"
              size="sm"
              className="h-7 gap-1 text-xs"
              disabled={activeCount === 0}
              onClick={onClearAll}
            >
              <RotateCcw className="size-3" aria-hidden="true" />
              {t("Reset")}
            </Button>
          }
        >
          {fields.map((field) => (
            <TopToolbarOption key={field.id} label={field.label}>
              {field.control}
            </TopToolbarOption>
          ))}
        </TopToolbarSection>
        {options && <TopToolbarSection title={t("Display")}>{options}</TopToolbarSection>}
      </PopoverContent>
    </Popover>
  );
}

function TopToolbarSection({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-3 border-t border-line px-4 pb-4 pt-3 first:border-t-0"
    >
      <div className="flex min-h-7 items-center justify-between gap-2">
        <h2 id={titleId} className="text-(length:--font-size-ui) font-semibold text-ink">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function TopToolbarOption({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div
      role="group"
      aria-label={label}
      className="grid items-start gap-1 sm:grid-cols-[96px_minmax(0,1fr)] sm:gap-3"
    >
      <span aria-hidden="true" className="flex items-center text-xs text-ink-2 sm:min-h-control-sm">
        {label}
      </span>
      <div className="flex min-w-0 items-center">{children}</div>
    </div>
  );
}

export function TopToolbarChecklist<Value extends string>({
  options,
  selected,
  onToggle,
}: {
  options: readonly { value: Value; label: string }[];
  selected: (value: Value) => boolean;
  onToggle: (value: Value) => void;
}) {
  return (
    <div className="grid w-full grid-cols-2 gap-x-3">
      {options.map((option) => (
        <label
          key={option.value}
          className="flex min-h-control-sm min-w-0 cursor-pointer items-center gap-2 text-xs text-ink pointer-coarse:min-h-11"
        >
          <Input
            type="checkbox"
            checked={selected(option.value)}
            onChange={() => onToggle(option.value)}
          />
          <span className="truncate">{option.label}</span>
        </label>
      ))}
    </div>
  );
}

export function TopToolbarFilterChips({
  children,
  inset = false,
}: {
  children: ReactNode;
  inset?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex shrink-0 flex-wrap items-center gap-1.5 border-b border-line py-2",
        inset ? "mx-4 sm:mx-6" : "px-4 sm:px-6",
      )}
    >
      {children}
    </div>
  );
}

export function TopToolbarFilterChip({ label, onClear }: { label: string; onClear: () => void }) {
  const { t } = useI18n();
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={onClear}
      aria-label={t("Clear {label} filter", { label })}
    >
      {label}
      <X className="size-3" />
    </Button>
  );
}

export function TopToolbarReset({
  hasActiveFilters,
  onReset,
  title,
  className,
}: {
  hasActiveFilters: boolean;
  onReset: () => void;
  title?: string;
  className?: string;
}) {
  const { t } = useI18n();
  return hasActiveFilters ? (
    <Button
      variant="ghost"
      size="sm"
      onClick={onReset}
      title={title ?? t("Reset filters")}
      className={className}
    >
      <RotateCcw className="size-3" />
      {t("Clear all")}
    </Button>
  ) : null;
}
