import { useId, type ReactNode } from "react";
import { ListFilter, RotateCcw, Search, X } from "lucide-react";
import { Button } from "@medias/ui/button";
import { Input } from "@medias/ui/input";
import { MorphPopover, type MorphPanel } from "@medias/ui/morph-popover";
import { cn } from "@medias/ui/utils";
import { useI18n } from "@/lib/i18n";

export function TopToolbar({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      role="toolbar"
      className={cn(
        "@container/toolbar relative flex min-h-11 shrink-0 flex-wrap items-center gap-1 px-4 py-2 sm:px-6 short:py-0.5",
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
    <div className={cn("relative min-w-0 flex-1", className)}>
      <Search className="pointer-events-none absolute left-2 top-1/2 size-3 -translate-y-1/2 text-ink-3" />
      <Input
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel === undefined ? placeholder : (ariaLabel ?? undefined)}
        className="h-control-sm border-transparent bg-inset pl-7 pr-7 text-xs shadow-none pointer-coarse:pr-11"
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
  beside,
  columns = 1,
}: {
  activeCount: number;
  fields: readonly CollectionFilterField[];
  onClearAll: () => void;
  className?: string;
  label?: string;
  options?: ReactNode;
  beside?: MorphPanel;
  columns?: 1 | 2;
}) {
  const { t } = useI18n();
  const triggerLabel = label ?? t("Filter");
  const filters: MorphPanel = {
    id: "filters",
    label: triggerLabel,
    frameClassName: activeCount > 0 ? "bg-hover" : undefined,
    adornment: <TopToolbarReset hasActiveFilters={activeCount > 0} onReset={onClearAll} />,
    className: cn(
      "flex w-96 max-w-[calc(100vw-2rem)] flex-col short:md:w-160",
      columns === 2 && "md:w-160",
    ),
    trigger: (
      <Button
        variant="ghost"
        size="sm"
        className={cn(
          "gap-1.5 text-xs font-normal text-ink-2 data-popup-open:bg-hover pointer-coarse:min-h-11 pointer-coarse:min-w-11",
          activeCount > 0 && "pr-1",
        )}
      >
        <ListFilter className="size-3.5" aria-hidden="true" />
        <span className="@max-md/toolbar:sr-only">{triggerLabel}</span>
        {activeCount > 0 && (
          <span className="rounded-chip bg-accent-tint px-1 text-(length:--font-size-micro) text-accent-ink">
            {activeCount}
          </span>
        )}
      </Button>
    ),
    content: () => (
      <>
        <TopToolbarSection
          columns={columns}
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
            <TopToolbarOption key={field.id} label={field.label} narrow={columns === 2}>
              {field.control}
            </TopToolbarOption>
          ))}
        </TopToolbarSection>
        {options && <TopToolbarSection title={t("Display")}>{options}</TopToolbarSection>}
      </>
    ),
  };
  return <MorphPopover className={className} panels={beside ? [filters, beside] : [filters]} />;
}

function TopToolbarSection({
  title,
  action,
  columns = 1,
  children,
}: {
  title: string;
  action?: ReactNode;
  columns?: 1 | 2;
  children: ReactNode;
}) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className={cn(
        "flex flex-col gap-3 border-t border-line px-4 pb-4 pt-3 first:border-t-0 short:md:grid short:md:grid-cols-2",
        columns === 2 && "grid grid-cols-2",
      )}
    >
      <div className="col-span-full flex min-h-7 items-center justify-between gap-2">
        <h2 id={titleId} className="text-(length:--font-size-ui) font-semibold text-ink">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function TopToolbarOption({
  label,
  narrow = false,
  children,
}: {
  label: string;
  narrow?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        "grid content-start items-start gap-1 short:md:grid-cols-1 short:md:gap-1",
        narrow
          ? "md:grid-cols-[96px_minmax(0,1fr)] md:gap-3"
          : "sm:grid-cols-[96px_minmax(0,1fr)] sm:gap-3",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "flex items-center text-xs text-ink-2 short:md:min-h-0",
          narrow ? "md:min-h-control-sm" : "sm:min-h-control-sm",
        )}
      >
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

export function TopToolbarReset({
  hasActiveFilters,
  onReset,
  className,
}: {
  hasActiveFilters: boolean;
  onReset: () => void;
  className?: string;
}) {
  const { t } = useI18n();
  return hasActiveFilters ? (
    <Button
      variant="ghost"
      size="icon"
      onClick={onReset}
      aria-label={t("Reset filters")}
      title={t("Reset filters")}
      className={cn(
        "size-(--control-height-sm) shrink-0 text-red hover:bg-red/10 hover:text-red pointer-coarse:size-11",
        className,
      )}
    >
      <X className="size-3.5" aria-hidden="true" />
    </Button>
  ) : null;
}
