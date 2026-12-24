import type { ComponentProps } from "react";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@medias/ui/table";
import { cn } from "@medias/ui/utils";

export function StackedTable({ className, ...props }: ComponentProps<typeof Table>) {
  return <Table className={cn("@max-xl:block", className)} {...props} />;
}

export function StackedColumns(props: ComponentProps<"colgroup">) {
  return <colgroup className="@max-xl:hidden" {...props} />;
}

export function StackedHeader(props: ComponentProps<"thead">) {
  return <TableHeader className="@max-xl:hidden" {...props} />;
}

export function StackedBody(props: ComponentProps<"tbody">) {
  return <TableBody className="@max-xl:block" {...props} />;
}

export function StackedRow({ className, ...props }: ComponentProps<"tr">) {
  return (
    <TableRow
      className={cn(
        "@max-xl:relative @max-xl:flex @max-xl:flex-wrap @max-xl:items-center @max-xl:gap-x-3 @max-xl:gap-y-2 @max-xl:border-b @max-xl:border-line-soft @max-xl:p-3 @max-xl:last:border-b-0",
        className,
      )}
      {...props}
    />
  );
}

export function StackedCell({ className, ...props }: ComponentProps<"td">) {
  return (
    <TableCell
      className={cn(
        "@max-xl:block @max-xl:h-auto @max-xl:min-w-0 @max-xl:border-0 @max-xl:p-0 @max-xl:first:pl-0 @max-xl:group-data-[variant=spreadsheet]/table:h-auto",
        className,
      )}
      {...props}
    />
  );
}

export function StackedLabel({ children }: { children: React.ReactNode }) {
  return <span className="mr-1 text-xs text-ink-3 @xl:hidden">{children}</span>;
}
