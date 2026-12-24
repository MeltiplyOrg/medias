import { Select, SelectContent, SelectItem, SelectTrigger } from "@medias/ui/select";
import { GlideTableRow, TableCell, TableRow } from "@medias/ui/table";
import { cn } from "@medias/ui/utils";
import { useI18n } from "@/lib/i18n";

const CARD_CELL =
  "@max-4xl:block @max-4xl:h-auto @max-4xl:border-0 @max-4xl:p-0 @max-4xl:text-left @max-4xl:whitespace-normal @max-4xl:first:pl-0 @max-4xl:group-data-[variant=directory]/table:h-auto @max-4xl:group-data-[variant=directory]/table:py-0 @max-4xl:group-data-[variant=spreadsheet]/table:h-auto";

const CARD_ROW =
  "@max-4xl:grid @max-4xl:grid-cols-12 @max-4xl:content-start @max-4xl:items-center @max-4xl:gap-x-2 @max-4xl:gap-y-2 @max-4xl:rounded-card @max-4xl:border @max-4xl:border-line-soft @max-4xl:p-3";

export function CardTableHeader({ children }: { children: React.ReactNode }) {
  return (
    <thead className="@max-4xl:hidden">
      <TableRow>{children}</TableRow>
    </thead>
  );
}

export function CardTableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  return (
    <tbody
      className={cn(
        "@max-4xl:grid @max-4xl:gap-2 @max-4xl:p-2 @2xl:@max-4xl:grid-cols-2",
        className,
      )}
      {...props}
    />
  );
}

export function CardRow({ className, ...props }: React.ComponentProps<typeof TableRow>) {
  return <TableRow className={cn(CARD_ROW, className)} {...props} />;
}

export function CardGlideRow({ className, ...props }: React.ComponentProps<typeof GlideTableRow>) {
  return <GlideTableRow className={cn(CARD_ROW, className)} {...props} />;
}

export function CardCell({ className, ...props }: React.ComponentProps<typeof TableCell>) {
  return <TableCell className={cn(CARD_CELL, className)} {...props} />;
}

export function CardLabel({ children }: { children: React.ReactNode }) {
  return (
    <span className="block font-sans text-(length:--font-size-micro) leading-tight font-normal text-ink-3 @4xl:hidden">
      {children}
    </span>
  );
}

export function CardSortSelect<Value extends string>({
  value,
  options,
  onChange,
}: {
  value: Value;
  options: readonly { value: Value; label: string }[];
  onChange: (value: Value) => void;
}) {
  const { t } = useI18n();
  const sortLabel = (metric: string) => t("Sort by {metric}", { metric });
  const current = options.find((option) => option.value === value);
  const label = sortLabel(current?.label ?? "");
  return (
    <div className="@4xl:hidden">
      <Select
        value={value}
        onValueChange={(next) => {
          const matched = options.find((option) => option.value === next);
          if (matched) onChange(matched.value);
        }}
      >
        <SelectTrigger aria-label={label} className="w-auto">
          {label}
        </SelectTrigger>
        <SelectContent align="end" aria-label={label}>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
