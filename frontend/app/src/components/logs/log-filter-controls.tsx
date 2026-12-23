import { Button } from "@medias/ui/button";
import { Input } from "@medias/ui/input";
import { cn } from "@medias/ui/utils";

export function CheckChip({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <label
      className={cn(
        "inline-flex cursor-pointer items-center gap-1.5 rounded-chip border px-2 py-1 text-xs transition-colors",
        checked
          ? "border-accent bg-accent-tint text-accent-ink"
          : "border-line bg-surface text-ink-2 hover:bg-hover",
      )}
    >
      <Input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="size-3.5"
      />
      {children}
    </label>
  );
}

export function ChoiceChip({
  selected,
  onClick,
  children,
  className,
}: {
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "h-auto min-h-0 justify-start gap-1.5 whitespace-normal rounded-chip border px-2 py-1 text-left text-xs font-normal shadow-none",
        selected
          ? "border-accent bg-accent-tint text-accent-ink hover:bg-accent-tint"
          : "border-line bg-surface text-ink-2 hover:bg-hover",
        className,
      )}
    >
      {children}
    </Button>
  );
}

export function FilterSection({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section aria-label={label} className="space-y-1.5">
      <h3 className="text-xs font-semibold text-ink">{label}</h3>
      {children}
    </section>
  );
}

export function toggleList<T>(values: readonly T[], value: T): T[] {
  return values.includes(value) ? values.filter((entry) => entry !== value) : [...values, value];
}
