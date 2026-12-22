import React from "react";
import { Check, ChevronDown, Minus, Plus } from "lucide-react";
import { Button } from "@medias/ui/button";
import { SegmentedControl } from "@medias/ui/segmented-control";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  FilterChecklist,
} from "@medias/ui/dropdown-menu";
import { FilterSelect } from "@medias/ui/select";
import {
  TopToolbar,
  TopToolbarSearch,
  TopToolbarFilters,
  TopToolbarFilterChips,
  TopToolbarFilterChip,
  TopToolbarReset,
  TopToolbarOption,
} from "@/components/layout/top-toolbar";
import { TopToolbarButton } from "@/components/primitives/top-toolbar-button";
import {
  BrandProfileFilterSelect,
  brandProfileFilterLabel,
} from "@/components/workspace/brand-profile-select";
import {
  PlatformFilterSelect,
  platformFilterLabel,
} from "@/components/workspace/platform-filter-select";
import { MorphingText } from "@medias/ui/morphing-text";
import { useI18n } from "@/lib/i18n";
import type { PostGroupBy } from "./post-groups";
import type { PostViewMode, PostStatusFilter, PostSortKey, BrandProfile } from "./types";
import {
  POST_COLLECTION_MODES,
  POST_VIEW_OPTIONS,
  postAnalyticsColumns,
  postViewLabel,
  type PostCollectionMode,
} from "./post-view-options";

const GRID_COLUMN_MIN = 2;
const GRID_COLUMN_MAX = 5;
const SORT_OPTIONS = ["date-desc", "date-asc"] as const;
const GROUP_OPTIONS = ["none", "status", "profile"] as const;

export interface PostsToolbarProps {
  searchQuery: string;
  onSearchChange: (query: string) => void;
  viewMode: PostCollectionMode;
  onViewModeChange: (mode: PostViewMode) => void;
  groupBy: PostGroupBy;
  onGroupByChange: (group: PostGroupBy) => void;
  columns: number;
  onColumnsChange: (updater: (columns: number) => number) => void;
  hiddenColumns: ReadonlySet<string>;
  onToggleColumn: (column: string) => void;
  statusFilter: Exclude<PostStatusFilter, "all">[];
  onStatusChange: (status: Exclude<PostStatusFilter, "all">[]) => void;
  platformFilter: string[];
  onPlatformChange: (platforms: string[]) => void;
  profileFilter: string[];
  onProfileChange: (profiles: string[]) => void;
  dateFilter: string;
  onDateChange: (date: string) => void;
  sortKey: PostSortKey;
  onSortChange: (key: PostSortKey) => void;
  brandProfiles: BrandProfile[];
  unresolvedProfileIds: readonly string[];
}

function MobilePostViewMenu({
  value,
  onChange,
}: {
  value: PostCollectionMode;
  onChange: (mode: PostCollectionMode) => void;
}) {
  const { t } = useI18n();
  const current = POST_VIEW_OPTIONS[value];
  const CurrentIcon = current.icon;
  const activeLabel = postViewLabel(value, t);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          aria-label={`${t("Post view")}: ${activeLabel}`}
          className="max-sm:order-4 pointer-coarse:min-w-11 max-sm:justify-center sm:hidden"
        >
          <CurrentIcon className="size-3.5" aria-hidden="true" />
          <span className="hidden min-[360px]:inline">{activeLabel}</span>
          <ChevronDown className="size-3" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuRadioGroup
          value={value}
          aria-label={t("Post view")}
          onValueChange={(next) => {
            if (next === "table" || next === "calendar" || next === "grid") onChange(next);
          }}
        >
          {POST_COLLECTION_MODES.map((mode) => {
            const Icon = POST_VIEW_OPTIONS[mode].icon;
            return (
              <DropdownMenuRadioItem key={mode} value={mode}>
                <Icon className="size-3.75" aria-hidden="true" />
                {postViewLabel(mode, t)}
              </DropdownMenuRadioItem>
            );
          })}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export const PostsToolbar = React.memo(function PostsToolbar({
  searchQuery,
  onSearchChange,
  viewMode,
  onViewModeChange,
  groupBy,
  onGroupByChange,
  columns,
  onColumnsChange,
  hiddenColumns,
  onToggleColumn,
  statusFilter,
  onStatusChange,
  platformFilter,
  onPlatformChange,
  profileFilter,
  onProfileChange,
  dateFilter,
  onDateChange,
  sortKey,
  onSortChange,
  brandProfiles,
  unresolvedProfileIds,
}: PostsToolbarProps) {
  const { t, tStatus, language } = useI18n();
  const columnOptions = [
    { id: "status", label: t("Status") },
    { id: "channels", label: t("Channels") },
    { id: "date", label: t("Publish date") },
    { id: "profile", label: t("Brand Profile") },
    ...postAnalyticsColumns(t).map((column) => ({ id: column.id, label: column.name })),
  ];
  const activeCount =
    Number(statusFilter.length > 0) +
    Number(platformFilter.length > 0) +
    Number(profileFilter.length > 0) +
    Number(dateFilter !== "all");
  const profileLabel =
    profileFilter.length > 1
      ? t("{count} Brand Profiles", { count: profileFilter.length })
      : brandProfileFilterLabel(profileFilter[0] ?? null, brandProfiles, t);
  const statusLabel =
    statusFilter.length === 0
      ? t("All statuses")
      : statusFilter.length === 1
        ? tStatus(statusFilter[0])
        : t("{count} statuses", { count: statusFilter.length });
  const platformLabel = platformFilterLabel(platformFilter, t);
  const dateLabel =
    dateFilter === "today"
      ? t("Today")
      : dateFilter === "next7"
        ? t("Next 7 days")
        : dateFilter === "past30"
          ? t("Past 30 days")
          : t("All dates");
  const reset = () => {
    onStatusChange([]);
    onPlatformChange([]);
    onProfileChange([]);
    onDateChange("all");
  };
  return (
    <>
      <TopToolbar className="max-sm:justify-between max-sm:py-1.5">
        <TopToolbarSearch
          key="search"
          value={searchQuery}
          onChange={onSearchChange}
          placeholder={t("Search posts...")}
          className="max-sm:order-1 max-sm:min-w-0 max-sm:flex-1"
        />
        <TopToolbarFilters
          key="filters"
          label={t("Filter & Sort")}
          activeCount={activeCount}
          onClearAll={reset}
          options={
            <>
              <TopToolbarOption label={t("Sort")}>
                <SegmentedControl
                  options={SORT_OPTIONS}
                  value={sortKey}
                  onChange={onSortChange}
                  label={t("Sort")}
                  renderOption={(key) => (key === "date-desc" ? t("Newest") : t("Oldest"))}
                />
              </TopToolbarOption>
              {viewMode === "table" && (
                <TopToolbarOption label={t("Group")}>
                  <SegmentedControl
                    options={GROUP_OPTIONS}
                    value={groupBy}
                    onChange={onGroupByChange}
                    label={t("Group")}
                    renderOption={(group) =>
                      group === "status"
                        ? t("Status")
                        : group === "profile"
                          ? t("Brand Profile")
                          : t("None")
                    }
                  />
                </TopToolbarOption>
              )}
              {viewMode === "table" && (
                <TopToolbarOption label={t("Columns")}>
                  {columnOptions.map((column) => {
                    const shown = !hiddenColumns.has(column.id);
                    return (
                      <Button
                        key={column.id}
                        variant={shown ? "secondary" : "outline"}
                        size="sm"
                        aria-pressed={shown}
                        className="rounded-chip px-2 text-(length:--font-size-micro) font-normal shadow-none"
                        onClick={() => onToggleColumn(column.id)}
                      >
                        {shown && <Check className="size-3" aria-hidden="true" />}
                        {column.label}
                      </Button>
                    );
                  })}
                </TopToolbarOption>
              )}
              {viewMode === "grid" && (
                <TopToolbarOption label={t("Columns")}>
                  <div className="flex items-center gap-1 text-xs tabular-nums">
                    <Button
                      variant="outline"
                      size="icon"
                      className="size-6.5"
                      aria-label={t("Decrease grid columns")}
                      disabled={columns <= GRID_COLUMN_MIN}
                      onClick={() =>
                        onColumnsChange((count) => Math.max(GRID_COLUMN_MIN, count - 1))
                      }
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
                      onClick={() =>
                        onColumnsChange((count) => Math.min(GRID_COLUMN_MAX, count + 1))
                      }
                    >
                      <Plus className="size-3" />
                    </Button>
                  </div>
                </TopToolbarOption>
              )}
            </>
          }
          className="max-sm:order-3"
          fields={[
            {
              id: "platform",
              label: t("Platform"),
              active: platformFilter.length > 0,
              onClear: () => onPlatformChange([]),
              control: (
                <PlatformFilterSelect
                  value={platformFilter}
                  onValueChange={onPlatformChange}
                  trigger={<TopToolbarButton label={platformLabel} className="w-full" />}
                />
              ),
            },
            {
              id: "profile",
              label: t("Brand Profile"),
              active: profileFilter.length > 0,
              onClear: () => onProfileChange([]),
              control: (
                <BrandProfileFilterSelect
                  value={profileFilter}
                  onValueChange={onProfileChange}
                  brandProfiles={brandProfiles}
                  unresolvedProfileIds={unresolvedProfileIds}

                  trigger={<TopToolbarButton label={profileLabel} className="w-full" />}
                />
              ),
            },
            {
              id: "status",
              label: t("Post status"),
              active: statusFilter.length > 0,
              onClear: () => onStatusChange([]),
              control: (
                <FilterChecklist<Exclude<PostStatusFilter, "all">>
                  value={statusFilter}
                  onValueChange={onStatusChange}
                  aggregateLabel={t("All statuses")}
                  options={[
                    { value: "scheduled", label: t("Scheduled") },
                    { value: "published", label: t("Published") },
                    { value: "draft", label: t("Drafts") },
                    { value: "failed", label: t("Failed") },
                  ]}
                  label={t("Post status")}
                  trigger={<TopToolbarButton label={statusLabel} className="w-full" />}
                />
              ),
            },
            {
              id: "date",
              label: t("Publish date"),
              active: dateFilter !== "all",
              onClear: () => onDateChange("all"),
              control: (
                <FilterSelect
                  value={dateFilter}
                  onValueChange={onDateChange}
                  aggregateOption={{ value: "all", label: t("All dates") }}
                  options={[
                    { value: "today", label: t("Today") },
                    { value: "next7", label: t("Next 7 days") },
                    { value: "past30", label: t("Past 30 days") },
                  ]}
                  ariaLabel={t("Publish date")}
                  trigger={<TopToolbarButton label={dateLabel} className="w-full" />}
                />
              ),
            },
          ]}
        />
        <SegmentedControl
          key="view"
          options={POST_COLLECTION_MODES}
          value={viewMode}
          onChange={onViewModeChange}
          label={t("Post view")}
          className="max-sm:hidden overflow-x-auto sm:ml-auto sm:w-auto"
          renderOption={(mode) => {
            const Icon = POST_VIEW_OPTIONS[mode].icon;
            return (
              <>
                <Icon className="size-3.5" aria-hidden="true" />
                <span className="sr-only sm:not-sr-only">{postViewLabel(mode, t)}</span>
              </>
            );
          }}
        />
        <MobilePostViewMenu value={viewMode} onChange={onViewModeChange} />
        <div aria-hidden="true" className="hidden h-0 basis-full max-sm:order-2 max-sm:block" />
      </TopToolbar>
      {activeCount > 0 && (
        <TopToolbarFilterChips>
          {statusFilter.length > 0 && (
            <TopToolbarFilterChip
              label={`${t("Status")}: ${statusLabel}`}
              onClear={() => onStatusChange([])}
            />
          )}
          {platformFilter.length > 0 && (
            <TopToolbarFilterChip label={platformLabel} onClear={() => onPlatformChange([])} />
          )}
          {profileFilter.length > 0 && (
            <TopToolbarFilterChip label={profileLabel} onClear={() => onProfileChange([])} />
          )}
          {dateFilter !== "all" && (
            <TopToolbarFilterChip label={dateLabel} onClear={() => onDateChange("all")} />
          )}
          <TopToolbarReset hasActiveFilters onReset={reset} className="ml-auto" />
        </TopToolbarFilterChips>
      )}
    </>
  );
});
