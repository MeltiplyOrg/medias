import { Minus, Plus } from "lucide-react";
import { Button } from "@medias/ui/button";
import { MorphingText } from "@medias/ui/morphing-text";
import { TopToolbarChecklist } from "@/components/layout/top-toolbar";
import { useI18n } from "@/lib/i18n";
import { postAnalyticsColumns } from "./post-view-options";
import { GRID_COLUMN_CHOICES } from "./use-post-view-preferences";

const GRID_COLUMN_MIN = GRID_COLUMN_CHOICES[0];
const GRID_COLUMN_MAX = GRID_COLUMN_CHOICES[GRID_COLUMN_CHOICES.length - 1];

export function GridColumnStepper({
  columns,
  onColumnsChange,
}: {
  columns: number;
  onColumnsChange: (updater: (columns: number) => number) => void;
}) {
  const { t, language } = useI18n();
  return (
    <div
      role="group"
      aria-label={t("Columns")}
      className="flex items-center justify-between gap-6 border-t border-line-soft py-1.5 pl-3 pr-2 max-sm:hidden"
    >
      <span aria-hidden="true" className="text-xs text-ink-2">
        {t("Columns")}
      </span>
      <div className="flex items-center gap-1 text-xs tabular-nums">
        <Button
          variant="outline"
          size="icon"
          className="size-6.5"
          aria-label={t("Decrease grid columns")}
          disabled={columns <= GRID_COLUMN_MIN}
          onClick={() => onColumnsChange((count) => Math.max(GRID_COLUMN_MIN, count - 1))}
        >
          <Minus className="size-3" />
        </Button>
        <span className="w-5 text-center">
          <MorphingText value={columns} locale={language} />
        </span>
        <Button
          variant="outline"
          size="icon"
          className="size-6.5"
          aria-label={t("Increase grid columns")}
          disabled={columns >= GRID_COLUMN_MAX}
          onClick={() => onColumnsChange((count) => Math.min(GRID_COLUMN_MAX, count + 1))}
        >
          <Plus className="size-3" />
        </Button>
      </div>
    </div>
  );
}

export function TableColumnChecklist({
  hiddenColumns,
  onToggleColumn,
}: {
  hiddenColumns: ReadonlySet<string>;
  onToggleColumn: (column: string) => void;
}) {
  const { t } = useI18n();
  const options = [
    { value: "status", label: t("Status") },
    { value: "channels", label: t("Channels") },
    { value: "date", label: t("Publish date") },
    { value: "profile", label: t("Brand Profile") },
    ...postAnalyticsColumns(t).map((column) => ({ value: column.id, label: column.name })),
  ];
  return (
    <div
      role="group"
      aria-label={t("Columns")}
      className="w-64 border-t border-line-soft px-3 py-2"
    >
      <span aria-hidden="true" className="mb-1 block text-xs text-ink-2">
        {t("Columns")}
      </span>
      <TopToolbarChecklist
        options={options}
        selected={(column) => !hiddenColumns.has(column)}
        onToggle={onToggleColumn}
      />
    </div>
  );
}
