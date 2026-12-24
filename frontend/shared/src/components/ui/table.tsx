import type { ComponentProps } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { domMax, LazyMotion, m } from "motion/react";
import { useReducedMotionPreference } from "../primitives/use-reduced-motion";
import { Button } from "@medias/ui/button";
import { cn } from "@medias/ui/utils";

export function Table({
  variant = "spreadsheet",
  className,
  ...props
}: ComponentProps<"table"> & { variant?: "spreadsheet" | "directory" }) {
  return (
    <table
      data-variant={variant}
      className={cn(
        "group/table w-full table-fixed border-separate border-spacing-0 text-(length:--font-size-control)",
        className,
      )}
      {...props}
    />
  );
}

export function TableHeader(props: ComponentProps<"thead">) {
  return <thead {...props} />;
}

export function TableBody(props: ComponentProps<"tbody">) {
  return <tbody {...props} />;
}

const ROW = "group/row hover:bg-hover data-[selected=true]:bg-accent-tint";
const ROW_GLIDE = { type: "spring", stiffness: 450, damping: 36, mass: 0.8 } as const;

export function TableRow({ className, ...props }: ComponentProps<"tr">) {
  return <tr className={cn(ROW, className)} {...props} />;
}

export function GlideTableRow({
  order,
  className,
  children,
  onClick,
}: {
  order: string;
  className?: string;
  children: React.ReactNode;
  onClick?: () => void;
}) {
  const reduced = useReducedMotionPreference();
  return (
    <LazyMotion features={domMax} strict>
      <m.tr
        layout={reduced ? false : "position"}
        layoutDependency={order}
        transition={ROW_GLIDE}
        className={cn(ROW, className)}
        onClick={onClick}
      >
        {children}
      </m.tr>
    </LazyMotion>
  );
}

export function TableHead({ className, ...props }: ComponentProps<"th">) {
  return (
    <th
      scope="col"
      className={cn(
        "sticky top-0 z-10 h-8 border-b border-line-soft bg-surface px-2 text-left text-xs font-medium text-ink-3 first:pl-4 sm:first:pl-6 group-data-[variant=directory]/table:h-10",
        className,
      )}
      {...props}
    />
  );
}

export function SortableTableHead({
  children,
  sorted = false,
  align = "left",
  className,
  buttonClassName,
  onSort,
  "aria-label": ariaLabel,
  ...props
}: Omit<ComponentProps<"th">, "onClick"> & {
  sorted?: false | "ascending" | "descending";
  align?: "left" | "right";
  buttonClassName?: string;
  onSort: () => void;
}) {
  const Icon = sorted === "ascending" ? ArrowUp : sorted === "descending" ? ArrowDown : ArrowUpDown;
  return (
    <TableHead
      aria-sort={sorted === false ? "none" : sorted}
      className={cn(
        "whitespace-nowrap pointer-coarse:h-11",
        align === "right" && "text-right",
        className,
      )}
      {...props}
    >
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={onSort}
        aria-label={ariaLabel}
        className={cn(
          "group/sort h-6 gap-1 whitespace-nowrap px-1 text-xs font-medium text-ink-3 hover:text-ink pointer-coarse:min-h-11",
          align === "left" ? "-ml-1 justify-start" : "relative -mr-1 ml-auto",
          sorted !== false && "text-ink",
          buttonClassName,
        )}
      >
        {children}
        <Icon
          className={cn(
            "size-3 shrink-0 transition-opacity motion-reduce:transition-none",
            align === "right" && "absolute right-full -mr-0.5",
            sorted === false &&
              "opacity-0 group-focus-visible/sort:opacity-60 group-hover/sort:opacity-60 pointer-coarse:opacity-60",
          )}
          aria-hidden="true"
        />
      </Button>
    </TableHead>
  );
}

export function TableCell({ className, ...props }: ComponentProps<"td">) {
  return (
    <td
      className={cn(
        "h-10 border-b border-line-soft px-2 text-ink-2 first:pl-4 sm:first:pl-6 group-data-[variant=spreadsheet]/table:h-9 group-data-[variant=directory]/table:h-16 group-data-[variant=directory]/table:py-2.5",
        className,
      )}
      {...props}
    />
  );
}
