import type { ComponentProps, ReactNode } from "react";
import { Button } from "@medias/ui/button";
import { cn } from "@medias/ui/utils";

export function FigureValue({ children }: { children: ReactNode }) {
  return (
    <span className="font-mono text-3xl font-semibold leading-none tabular-nums text-ink">
      {children}
    </span>
  );
}

export function Figure({
  value,
  caption,
  className,
  ...props
}: { value: ReactNode; caption: ReactNode } & Omit<ComponentProps<"p">, "children">) {
  return (
    <p className={cn("flex flex-wrap items-baseline gap-x-2", className)} {...props}>
      <FigureValue>{value}</FigureValue>
      <span className="text-xs text-ink-3">{caption}</span>
    </p>
  );
}

export function ToggleChip({
  pressed,
  className,
  ...props
}: Omit<ComponentProps<typeof Button>, "variant" | "size" | "aria-pressed"> & {
  pressed: boolean;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className={cn(
        "h-7 gap-1.5 rounded-full bg-hover px-2.5 text-xs text-ink-2 aria-pressed:bg-accent-tint aria-pressed:text-accent-ink",
        className,
      )}
      aria-pressed={pressed}
      {...props}
    />
  );
}

export function BarRow({
  as: Row = "div",
  leading,
  value,
  valueTitle,
  children,
}: {
  as?: "div" | "li";
  leading: ReactNode;
  value: ReactNode;
  valueTitle?: string;
  children: ReactNode;
}) {
  return (
    <Row className="flex items-center gap-2.5">
      {leading}
      {children}
      <span
        className="w-14 shrink-0 text-right font-mono text-xs tabular-nums text-ink"
        title={valueTitle}
      >
        {value}
      </span>
    </Row>
  );
}
