import { Card, CardContent, CardHeader, CardTitle } from "@medias/ui/card";
import { Empty, EmptyDescription } from "@medias/ui/empty";

export function InsightCard({
  action,
  children,
  description,
  title,
}: {
  action?: React.ReactNode;
  children: React.ReactNode;
  description?: string;
  title: string;
}) {
  return (
    <Card className="flex h-full flex-col">
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-2 space-y-0 p-4 pb-0">
        <div className="flex min-w-0 flex-col gap-1">
          <CardTitle className="text-sm">{title}</CardTitle>
          {description && <p className="text-xs text-ink-3">{description}</p>}
        </div>
        {action}
      </CardHeader>
      <CardContent className="flex flex-1 flex-col p-4">{children}</CardContent>
    </Card>
  );
}

export function EmptyInsight({
  message,
  title,
  description,
}: {
  message: string;
  title?: string;
  description?: string;
}) {
  const body = (
    <Empty className="min-h-40 p-6">
      <EmptyDescription>{message}</EmptyDescription>
    </Empty>
  );
  return title ? (
    <InsightCard title={title} description={description}>
      {body}
    </InsightCard>
  ) : (
    body
  );
}

export function ScreenReaderSeriesTable({
  caption,
  rowHeader,
  columns,
  rows,
  formatCell,
}: {
  caption: string;
  rowHeader: string;
  columns: readonly { key: string; label: string }[];
  rows: readonly Record<string, number | string | null>[];
  formatCell: (row: Record<string, number | string | null>, columnKey: string) => string;
}) {
  return (
    <div className="sr-only">
      <table>
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">{rowHeader}</th>
            {columns.map((column) => (
              <th key={column.key} scope="col">
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={String(row.label)}>
              <th scope="row">{row.label}</th>
              {columns.map((column) => (
                <td key={column.key}>{formatCell(row, column.key)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
