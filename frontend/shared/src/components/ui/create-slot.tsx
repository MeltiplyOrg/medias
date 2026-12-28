import type { ComponentProps } from "react";
import { Plus, type LucideIcon } from "lucide-react";
import { Button } from "@medias/ui/button";
import { cn } from "@medias/ui/utils";

const LAYOUTS = {
  row: "h-14 w-full gap-2",
  tile: "h-full min-h-40 w-full flex-col gap-2",
  pill: "h-8 shrink-0 gap-1.5 rounded-full px-3 text-xs",
};

export function CreateSlot({
  label,
  icon: Icon = Plus,
  layout = "row",
  className,
  ...props
}: Omit<ComponentProps<typeof Button>, "variant" | "size" | "children"> & {
  label: string;
  icon?: LucideIcon;
  layout?: keyof typeof LAYOUTS;
}) {
  return (
    <Button
      type="button"
      variant="bare"
      data-create-slot={layout}
      className={cn(
        "group/slot justify-center rounded-card border border-dashed border-line-strong px-3 text-sm font-medium text-ink-2 transition-[color,border-color,background-color,scale] duration-200 hover:border-ink-3 hover:bg-hover hover:text-ink active:scale-99 motion-reduce:active:scale-none",
        LAYOUTS[layout],
        className,
      )}
      {...props}
    >
      <Icon
        className="size-4 transition-[scale,rotate] duration-500 ease-(--ease-spring) group-hover/slot:scale-125 group-hover/slot:rotate-90 motion-reduce:transition-none motion-reduce:group-hover/slot:scale-100 motion-reduce:group-hover/slot:rotate-0"
        aria-hidden="true"
      />
      {label}
    </Button>
  );
}
