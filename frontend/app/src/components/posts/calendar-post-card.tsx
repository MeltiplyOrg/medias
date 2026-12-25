import { FileText, Play } from "lucide-react";
import { cn } from "@medias/ui/utils";
import { MediaPreview } from "@/components/media/media-preview";
import { PlatformIcon } from "@/components/primitives/platform-icon";
import { useI18n } from "@/lib/i18n";
import {
  normalizePostStatus,
  resolveRowPreviewAttachment,
  resolveRowProviders,
  rowTitle,
} from "./posts-helpers";
import { publicationStatusPresentation, PUBLICATION_ICON_TONE } from "./status-presentation";
import type { PostRow } from "./types";
import { useFittingRows } from "./use-fitting-rows";

export function PostArt({ row, className }: { row: PostRow; className: string }) {
  const preview = resolveRowPreviewAttachment(row);
  if (!preview) {
    return (
      <span className={cn("flex items-center justify-center bg-inset text-ink-3", className)}>
        <FileText className="size-5" aria-hidden="true" />
      </span>
    );
  }
  return (
    <span className={cn("relative flex items-center justify-center bg-inset", className)}>
      <MediaPreview
        assetId={preview.asset_id}
        assetType={preview.asset.asset_type}
        enabled={preview.asset.status === "ready"}
        alt=""
        className="absolute inset-0 size-full object-cover"
        empty={<FileText className="size-5 text-ink-3" aria-hidden="true" />}
      />
      {preview.asset.asset_type === "video" && (
        <span className="relative flex size-6 items-center justify-center rounded-full bg-ink text-ink-inverse">
          <Play className="size-3" aria-hidden="true" />
        </span>
      )}
    </span>
  );
}

export function CardPlatforms({ row }: { row: PostRow }) {
  return (
    <span className="flex shrink-0 items-center gap-1">
      {resolveRowProviders(row)
        .slice(0, 3)
        .map((provider) => (
          <PlatformIcon key={provider} provider={provider} className="size-3" />
        ))}
    </span>
  );
}

function CalendarCellList({
  rows,
  formatTime,
}: {
  rows: PostRow[];
  formatTime: (date: string) => string;
}) {
  const { t } = useI18n();
  const { ref, rows: fitting } = useFittingRows<HTMLSpanElement>();
  const listed = rows.length > fitting ? rows.slice(0, fitting - 1) : rows;
  return (
    <span
      ref={ref}
      className="flex size-full min-h-0 flex-col overflow-hidden px-1.5 py-0.5 text-left text-(length:--font-size-micro) font-normal leading-tight"
    >
      {listed.map((row) => {
        const { tone, Icon } = publicationStatusPresentation(normalizePostStatus(row));
        return (
          <span key={row.id} className="flex h-3.75 min-w-0 shrink-0 items-center gap-1">
            <Icon className={cn("size-2.75 shrink-0", PUBLICATION_ICON_TONE[tone])} />
            <time dateTime={row.date} className="shrink-0 tabular-nums text-ink-3">
              {formatTime(row.date)}
            </time>
            <span className="min-w-0 truncate font-medium text-ink">{rowTitle(row, t)}</span>
          </span>
        );
      })}
      {rows.length > listed.length && (
        <span className="flex h-3.75 shrink-0 items-center text-ink-3">
          {t("+{count} more", { count: rows.length - listed.length })}
        </span>
      )}
    </span>
  );
}

export function CalendarCellCard({ row, time }: { row: PostRow; time: string }) {
  const { t } = useI18n();
  const { tone, Icon } = publicationStatusPresentation(normalizePostStatus(row));
  const hasArt = resolveRowPreviewAttachment(row) !== null;
  return (
    <span className="flex size-full min-h-0 flex-col">
      {hasArt && <PostArt row={row} className="min-h-0 w-full flex-1" />}
      <span
        className={cn(
          "flex min-w-0 flex-col gap-0.5 px-1.5 py-1 text-left",
          !hasArt && "flex-1 justify-between",
        )}
      >
        <span
          className={cn(
            "min-w-0 whitespace-normal break-words text-(length:--font-size-micro) font-medium leading-tight text-ink",
            hasArt ? "line-clamp-1" : "line-clamp-3",
          )}
        >
          {rowTitle(row, t)}
        </span>
        <span className="flex min-w-0 items-center gap-1 text-(length:--font-size-micro) font-normal text-ink-3">
          <Icon className={cn("size-2.75 shrink-0", PUBLICATION_ICON_TONE[tone])} />
          <time dateTime={row.date} className="truncate tabular-nums">
            {time}
          </time>
          <span className="ml-auto flex shrink-0 items-center gap-1">
            <CardPlatforms row={row} />
          </span>
        </span>
      </span>
    </span>
  );
}

export function CalendarCellFace({
  rows,
  formatTime,
}: {
  rows: PostRow[];
  formatTime: (date: string) => string;
}) {
  const [first] = rows;
  return rows.length > 1 ? (
    <CalendarCellList rows={rows} formatTime={formatTime} />
  ) : (
    <CalendarCellCard row={first} time={formatTime(first.date)} />
  );
}

export function CalendarFanFace({ row, art, time }: { row: PostRow; art: PostRow; time: string }) {
  const { t, tStatus } = useI18n();
  const status = normalizePostStatus(row);
  const { tone, Icon } = publicationStatusPresentation(status);
  return (
    <span className="flex size-full min-h-0 flex-col gap-1.5 p-2 text-left">
      <PostArt row={art} className="min-h-0 w-full flex-1 overflow-hidden rounded-control" />
      <span className="flex items-center justify-between gap-1 text-(length:--font-size-micro) font-normal text-ink-3">
        <time dateTime={row.date} className="font-mono tabular-nums">
          {time}
        </time>
        <CardPlatforms row={row} />
      </span>
      <span className="line-clamp-2 min-h-8 whitespace-normal break-words text-xs font-semibold leading-tight text-ink">
        {rowTitle(row, t)}
      </span>
      <span className="flex min-w-0 items-center gap-1 text-(length:--font-size-micro) font-normal text-ink-3">
        <Icon className={cn("size-3 shrink-0", PUBLICATION_ICON_TONE[tone])} />
        <span className="truncate">{tStatus(status)}</span>
      </span>
    </span>
  );
}
