import React, { Fragment, startTransition, useEffect, useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@medias/ui/button";
import { MorphingText } from "@medias/ui/morphing-text";
import { MeasuredSkeleton } from "@medias/ui/measured-skeleton";
import { Table, TableBody, TableRow, TableCell } from "@medias/ui/table";
import { CreateSlot } from "@medias/ui/create-slot";
import { useSmoothScrollContainer } from "@/components/layout/smooth-scroll";
import { StatusBadge } from "./status-badge";
import { useI18n } from "@/lib/i18n";
import { usePublishingTimeZone } from "@/context/publishing-timezone.context";
import { cn } from "@medias/ui/utils";
import { POST_COLUMN_WIDTHS, usePostTableLayout } from "./post-table-layout";
import { PostTableHeader, type PostTableColumn } from "./post-table-header";
import { PostTableRow } from "./post-table-row";
import { groupPostRows, type PostGroupBy } from "./post-groups";
import { postAnalyticsColumns } from "./post-view-options";
import { brandProfileColorClass } from "@/types";
import { SAMPLE_BRAND_PROFILES, SAMPLE_POST_ROWS } from "./post-sample";
import {
  type BrandProfile,
  type PostRow,
  type PostSelectionProps,
  type PostSortKey,
} from "./types";

const initialVisiblePostCount = 12;
const visiblePostBatchSize = 12;

export interface PostTableViewProps extends PostSelectionProps {
  posts: PostRow[];
  isLoading: boolean;
  footer: React.ReactNode;
  onCreate?: () => void;
  emptyState: React.ReactNode;
  sortKey: PostSortKey;
  brandProfiles: BrandProfile[];
  groupBy: PostGroupBy;
  hiddenColumns: ReadonlySet<string>;
  onSortChange: (key: PostSortKey) => void;
  onViewDetails: (postId: string) => void;
  canMutate: boolean;
}

export const PostTableView = React.memo(function PostTableView({
  posts,
  isLoading,
  footer,
  onCreate,
  emptyState,
  sortKey,
  brandProfiles,
  groupBy,
  hiddenColumns,
  onSortChange,
  onViewDetails,
  selectedIds,
  onToggleSelection,
  onSetSelection,
  selectionDisabled,
  canSelect,
  canMutate,
}: PostTableViewProps) {
  const { t, tStatus, language } = useI18n();
  const timeZone = usePublishingTimeZone();
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [visiblePostCount, setVisiblePostCount] = useState(initialVisiblePostCount);
  const scrollRef = useSmoothScrollContainer();
  useEffect(() => {
    if (isLoading || visiblePostCount >= posts.length) return;
    let innerFrame = 0;
    const outerFrame = window.requestAnimationFrame(() => {
      innerFrame = window.requestAnimationFrame(() =>
        startTransition(() =>
          setVisiblePostCount((current) => Math.min(current + visiblePostBatchSize, posts.length)),
        ),
      );
    });
    return () => {
      window.cancelAnimationFrame(outerFrame);
      window.cancelAnimationFrame(innerFrame);
    };
  }, [isLoading, posts.length, visiblePostCount]);
  const bodyPosts = isLoading ? SAMPLE_POST_ROWS : posts;
  const bodyProfiles = isLoading ? SAMPLE_BRAND_PROFILES : brandProfiles;
  const groups = useMemo(
    () => groupPostRows(bodyPosts, groupBy, bodyProfiles),
    [bodyPosts, groupBy, bodyProfiles],
  );
  const profiles = useMemo(
    () => new Map(bodyProfiles.map((profile) => [profile.id, profile])),
    [bodyProfiles],
  );
  const selectableIds = (canSelect ? posts.filter(canSelect) : posts).map((post) => post.id);
  const selectedCount = selectableIds.reduce((count, id) => count + Number(selectedIds.has(id)), 0);
  const allSelected = selectableIds.length > 0 && selectedCount === selectableIds.length;
  const showStatus = !hiddenColumns.has("status");
  const showChannels = !hiddenColumns.has("channels");
  const showDate = !hiddenColumns.has("date");
  const showProfile = !hiddenColumns.has("profile");
  const analyticsColumns = useMemo(
    () => postAnalyticsColumns(t).filter((column) => !hiddenColumns.has(column.id)),
    [hiddenColumns, t],
  );
  const [layoutRef, layout] = usePostTableLayout();
  const columns: PostTableColumn[] = [
    { id: "post", name: t("Post") },
    ...(showStatus ? [{ id: "status" as const, name: t("Status") }] : []),
    ...(showChannels ? [{ id: "channels" as const, name: t("Channels") }] : []),
    ...(showDate ? [{ id: "date" as const, name: t("Publish date") }] : []),
    ...(showProfile ? [{ id: "profile" as const, name: t("Brand Profile") }] : []),
    ...analyticsColumns.map((column) => ({ ...column, metric: column.id })),
  ];
  const columnCount = layout === "stacked" ? 2 : columns.length + 1;
  const widths = POST_COLUMN_WIDTHS[layout === "stacked" ? "compact" : layout];
  const tableProps = { variant: "spreadsheet", "data-post-layout": layout } as const;
  const colgroup = (
    <colgroup>
      <col className="w-12" />
      <col />
      {layout !== "stacked" && (
        <>
          {showStatus && <col className={widths.status} />}
          {showChannels && <col className={widths.channels} />}
          {showDate && <col className={widths.date} />}
          {showProfile && <col className={widths.profile} />}
          {analyticsColumns.map((column) => (
            <col key={column.id} className={widths.metric} />
          ))}
        </>
      )}
    </colgroup>
  );
  const visiblePostsByGroup = useMemo(() => {
    if (visiblePostCount >= posts.length || isLoading) return null;
    let remaining = visiblePostCount;
    return new Map(
      groups.map((group) => {
        const visible = group.posts.slice(0, remaining);
        remaining = Math.max(0, remaining - visible.length);
        return [group.id, visible] as const;
      }),
    );
  }, [groups, isLoading, posts.length, visiblePostCount]);
  const body = (
    <TableBody>
      {groups.map((group) => {
        const isCollapsed = collapsed.has(group.id);
        const label = group.status
          ? tStatus(group.status)
          : group.id === "all"
            ? t("All posts")
            : (profiles.get(group.id)?.name ?? t("Unknown profile"));
        const visiblePosts = visiblePostsByGroup?.get(group.id) ?? group.posts;
        const hiddenCount = isCollapsed ? 0 : group.posts.length - visiblePosts.length;
        return (
          <Fragment key={group.id}>
            {groupBy !== "none" && (
              <TableRow
                data-post-group-row=""
                data-collapsed={isCollapsed || undefined}
                className="hover:bg-surface"
              >
                <TableCell
                  colSpan={columnCount}
                  className="h-11.5 border-line pt-2.5 group-data-[variant=spreadsheet]/table:h-11.5"
                >
                  <Button
                    variant="ghost"
                    className="h-9 justify-start gap-2 p-0 text-(length:--font-size-control) font-semibold text-ink hover:bg-transparent active:bg-transparent"
                    aria-expanded={!isCollapsed}
                    aria-label={t("Toggle {label} group", { label })}
                    onClick={() =>
                      setCollapsed((previous) => {
                        const next = new Set(previous);
                        if (next.has(group.id)) next.delete(group.id);
                        else next.add(group.id);
                        return next;
                      })
                    }
                  >
                    <ChevronDown data-post-group-chevron="" className="size-3.5" />
                    {group.status ? <StatusBadge status={group.status} compact /> : label}
                    <span className="text-xs font-normal tabular-nums text-ink-3">
                      <MorphingText value={group.posts.length} locale={language} />
                    </span>
                  </Button>
                </TableCell>
              </TableRow>
            )}
            {visiblePosts.map((post) => {
              const profile = profiles.get(post.brandProfileId);
              return (
                <PostTableRow
                  key={post.id}
                  layout={layout}
                  canMutate={canMutate}
                  post={post}
                  selected={selectedIds.has(post.id)}
                  collapsed={Boolean(isCollapsed)}
                  selectionDisabled={selectionDisabled || !(canSelect?.(post) ?? true)}
                  profileName={profile?.name ?? t("Unknown profile")}
                  profileColorClass={profile ? brandProfileColorClass(profile.color) : "bg-line"}
                  showStatus={showStatus}
                  showChannels={showChannels}
                  showDate={showDate}
                  showProfile={showProfile}
                  analyticsColumns={analyticsColumns}
                  timeZone={timeZone}
                  onToggleSelection={onToggleSelection}
                  onViewDetails={onViewDetails}
                />
              );
            })}
            {Array.from({ length: hiddenCount }, (_, index) => (
              <TableRow
                aria-hidden="true"
                className="invisible"
                data-post-placeholder-row=""
                key={`${group.id}-placeholder-${index}`}
              >
                <TableCell colSpan={columnCount} />
              </TableRow>
            ))}
          </Fragment>
        );
      })}
    </TableBody>
  );
  return (
    <div
      ref={scrollRef}
      className={cn(
        "min-h-0 flex-1 overflow-auto pb-island [scrollbar-gutter:stable]",
        selectedIds.size > 0 && "pb-32",
      )}
    >
      <Table {...tableProps} ref={layoutRef} aria-label={t("Posts table")}>
        {colgroup}
        <PostTableHeader
          layout={layout}
          columns={columns}
          sortKey={sortKey}
          onSortChange={onSortChange}
          selection={
            canMutate
              ? {
                  checked: allSelected,
                  disabled: selectionDisabled || selectableIds.length === 0,
                  label: t("Select all visible posts"),
                  onChange: () => onSetSelection(selectableIds, !allSelected),
                }
              : null
          }
        />
        {!isLoading && body}
      </Table>
      {isLoading && (
        <MeasuredSkeleton
          label={t("Loading posts…")}
          sample={
            <Table {...tableProps}>
              {colgroup}
              {body}
            </Table>
          }
        />
      )}
      {!isLoading && posts.length === 0 && (
        <div className="sticky left-0 flex w-full px-4">{emptyState}</div>
      )}
      {!isLoading && (
        <div className="sticky left-0 w-full px-4 sm:px-6">
          {onCreate && (
            <CreateSlot className="mt-3" label={t("Create new post")} onClick={onCreate} />
          )}
          {footer}
        </div>
      )}
    </div>
  );
});
