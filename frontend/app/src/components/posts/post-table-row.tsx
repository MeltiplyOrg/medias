import React from "react";
import { Paperclip } from "lucide-react";
import { Button } from "@medias/ui/button";
import { SelectionCheckbox } from "@medias/ui/input";
import { TableCell, TableRow } from "@medias/ui/table";
import { cn } from "@medias/ui/utils";
import {
  formatAnalyticsCompact,
  formatAnalyticsInteger,
} from "@/components/analytics/analytics-helpers";
import { METRIC_ICONS } from "@/components/analytics/metric-icons";
import { PlatformIcon } from "@/components/primitives/platform-icon";
import { postDateFormatters } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { PostTableLayout } from "./post-table-layout";
import {
  normalizePostStatus,
  resolveRowAnalytics,
  resolveRowProviders,
  rowTitle,
} from "./posts-helpers";
import type { PostAnalyticsColumn } from "./post-view-options";
import { StatusBadge } from "./status-badge";
import type { PostRow } from "./types";

const LONGEST_EXACT = 1_000_000;

interface PostTableRowProps {
  layout: PostTableLayout;
  post: PostRow;
  selected: boolean;
  collapsed: boolean;
  selectionDisabled: boolean | undefined;
  profileName: string;
  profileColorClass: string;
  showStatus: boolean;
  showChannels: boolean;
  showDate: boolean;
  showProfile: boolean;
  analyticsColumns: readonly PostAnalyticsColumn[];
  timeZone: string;
  onToggleSelection: (postId: string) => void;
  onViewDetails: (postId: string) => void;
  canMutate: boolean;
}

function PostRowCell({
  selectionCell = false,
  className,
  onClick,
  children,
}: {
  selectionCell?: boolean;
  className?: string;
  onClick?: React.MouseEventHandler<HTMLTableCellElement>;
  children: React.ReactNode;
}) {
  return (
    <TableCell
      data-post-cell=""
      data-post-selection-cell={selectionCell ? "" : undefined}
      className={selectionCell ? "relative" : undefined}
      onClick={onClick}
    >
      <div data-post-row-content="" className={className}>
        {children}
      </div>
    </TableCell>
  );
}

function PostTitle({
  post,
  onViewDetails,
  className,
}: Pick<PostTableRowProps, "post" | "onViewDetails"> & { className?: string }) {
  const { t } = useI18n();
  const attachments = post.post?.attachments.length ?? 0;
  return (
    <>
      <Button
        data-post-details
        variant="bare"
        className={cn(
          "block h-auto min-w-0 truncate p-0 text-left text-(length:--font-size-ui) font-normal hover:underline",
          className,
        )}
        title={t("View details")}
        onClick={(event) => {
          event.stopPropagation();
          onViewDetails(post.id);
        }}
      >
        {rowTitle(post, t)}
      </Button>
      {attachments > 0 && (
        <span className="inline-flex shrink-0 items-center gap-1 text-(length:--font-size-micro) text-ink-3">
          <Paperclip className="size-3" />
          {attachments}
        </span>
      )}
    </>
  );
}

function Channels({ post }: { post: PostRow }) {
  const providers = resolveRowProviders(post);
  return (
    <>
      {providers.map((provider) => (
        <PlatformIcon key={provider} provider={provider} className="size-3.5 shrink-0" />
      ))}
      {providers.length === 0 && <span className="text-ink-3">—</span>}
    </>
  );
}

function PublishDate({ post, timeZone }: Pick<PostTableRowProps, "post" | "timeZone">) {
  const { language } = useI18n();
  const date = new Date(post.date);
  const formats = postDateFormatters(language, timeZone);
  return (
    <>
      <time dateTime={post.date}>{formats.day.format(date)}</time>
      <span className="text-(length:--font-size-micro) text-ink-3">
        {formats.time.format(date)}
      </span>
    </>
  );
}

function Profile({
  profileName,
  profileColorClass,
}: Pick<PostTableRowProps, "profileName" | "profileColorClass">) {
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-xs" title={profileName}>
      <span className={cn("size-1.75 shrink-0 rounded-chip", profileColorClass)} />
      <span className="truncate">{profileName}</span>
    </span>
  );
}

function MetricValue({ value }: { value: number | null | undefined }) {
  const { language } = useI18n();
  if (value === null || value === undefined) return <span className="text-ink-3">-</span>;
  return value >= LONGEST_EXACT
    ? formatAnalyticsCompact(value, language)
    : formatAnalyticsInteger(value, language);
}

function hasMeasurement({ post, analyticsColumns }: PostTableRowProps) {
  const analytics = resolveRowAnalytics(post);
  return analyticsColumns.some(
    (column) => analytics?.[column.id] !== null && analytics?.[column.id] !== undefined,
  );
}

function StackedSummary(props: PostTableRowProps) {
  const analytics = resolveRowAnalytics(props.post);
  return (
    <>
      <span className="flex w-full min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 text-xs">
        {props.showStatus && <StatusBadge status={normalizePostStatus(props.post)} compact />}
        {props.showChannels && (
          <span className="flex items-center gap-1">
            <Channels post={props.post} />
          </span>
        )}
        {props.showDate && (
          <span className="flex items-baseline gap-1 whitespace-nowrap tabular-nums">
            <PublishDate post={props.post} timeZone={props.timeZone} />
          </span>
        )}
        {props.showProfile && <Profile {...props} />}
      </span>
      {hasMeasurement(props) && (
        <span className="grid w-full grid-cols-4 gap-x-2 gap-y-0.5">
          {props.analyticsColumns.map((column) => {
            const Icon = METRIC_ICONS[column.id];
            return (
              <span
                key={column.id}
                title={column.name}
                className="flex items-center gap-1 font-mono text-(length:--font-size-micro) tabular-nums"
              >
                <Icon className="size-3 shrink-0 text-ink-3" aria-hidden="true" />
                <span className="sr-only">{column.name}</span>
                <MetricValue value={analytics?.[column.id]} />
              </span>
            );
          })}
        </span>
      )}
    </>
  );
}

function ColumnCells(props: PostTableRowProps) {
  const compact = props.layout === "compact";
  const analytics = resolveRowAnalytics(props.post);
  return (
    <>
      {props.showStatus && (
        <PostRowCell className="min-w-0 overflow-hidden px-2">
          <StatusBadge
            status={normalizePostStatus(props.post)}
            compact
            className="min-w-0 leading-tight whitespace-normal"
          />
        </PostRowCell>
      )}
      {props.showChannels && (
        <PostRowCell className={cn("gap-1.5 px-2", compact && "gap-1 px-1")}>
          <Channels post={props.post} />
        </PostRowCell>
      )}
      {props.showDate && (
        <PostRowCell className="px-2">
          <span className="flex flex-col leading-tight whitespace-nowrap tabular-nums">
            <PublishDate post={props.post} timeZone={props.timeZone} />
          </span>
        </PostRowCell>
      )}
      {props.showProfile && (
        <PostRowCell className="min-w-0 px-2">
          <Profile {...props} />
        </PostRowCell>
      )}
      {props.analyticsColumns.map((column) => (
        <PostRowCell
          key={column.id}
          className={cn(
            "justify-end px-2 font-mono tabular-nums",
            compact && "px-1 text-(length:--font-size-micro)",
          )}
        >
          <MetricValue value={analytics?.[column.id]} />
        </PostRowCell>
      ))}
    </>
  );
}

export const PostTableRow = React.memo(function PostTableRow(props: PostTableRowProps) {
  const { t } = useI18n();
  const { post, onViewDetails } = props;
  const stacked = props.layout === "stacked";
  return (
    <TableRow
      data-post-row=""
      data-collapsed={props.collapsed || undefined}
      data-selected={props.selected || undefined}
      onClick={(event) => {
        if (event.target instanceof Element && event.target.closest("button, input, a")) return;
        event.currentTarget
          .querySelector<HTMLButtonElement>("[data-post-details]")
          ?.focus({ preventScroll: true });
        onViewDetails(post.id);
      }}
    >
      <PostRowCell
        selectionCell
        className="pl-4 pr-2 sm:pl-6"
        onClick={(event) => event.stopPropagation()}
      >
        {props.canMutate && (
          <SelectionCheckbox
            checked={props.selected}
            disabled={props.selectionDisabled}
            label={t("Select post")}
            onChange={() => props.onToggleSelection(post.id)}
          />
        )}
      </PostRowCell>
      {stacked ? (
        <PostRowCell className="min-w-0 px-2">
          <span className="flex w-full min-w-0 flex-col items-start gap-1">
            <span className="flex max-w-full items-center gap-2">
              <PostTitle
                post={post}
                onViewDetails={onViewDetails}
                className={cn(
                  "pointer-coarse:min-h-0",
                  !hasMeasurement(props) && "line-clamp-2 whitespace-normal break-words",
                )}
              />
            </span>
            <StackedSummary {...props} />
          </span>
        </PostRowCell>
      ) : (
        <>
          <PostRowCell className="min-w-0 gap-2 px-2">
            <PostTitle post={post} onViewDetails={onViewDetails} />
          </PostRowCell>
          <ColumnCells {...props} />
        </>
      )}
    </TableRow>
  );
});
