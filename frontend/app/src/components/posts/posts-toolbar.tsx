import React from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@medias/ui/button";
import { SegmentedControl } from "@medias/ui/segmented-control";
import { ChoiceList } from "@medias/ui/listbox";
import { MorphPopover, type MorphPanel } from "@medias/ui/morph-popover";
import { FilterSelect } from "@medias/ui/select";
import {
  TopToolbar,
  TopToolbarSearch,
  TopToolbarFilters,
  TopToolbarOption,
  TopToolbarChecklist,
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
  postViewLabel,
  type PostCollectionMode,
} from "./post-view-options";
import { GridColumnStepper, TableColumnChecklist } from "./post-view-columns";

const SORT_OPTIONS = ["date-desc", "date-asc"] as const;
const STATUS_OPTIONS = ["scheduled", "published", "draft", "failed"] as const;
const GROUP_OPTIONS = ["none", "status", "profile"] as const;

export interface PostsToolbarProps {
  searchable: boolean;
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

function usePostViewPanel(
  value: PostCollectionMode,
  onChange: (mode: PostCollectionMode) => void,
  settings: React.ReactNode,
): MorphPanel {
  const { t, language } = useI18n();
  const CurrentIcon = POST_VIEW_OPTIONS[value].icon;
  const activeLabel = postViewLabel(value, t);
  return {
    id: "view",
    label: t("Post view"),
    trigger: (
      <Button
        variant="ghost"
        size="sm"
        aria-label={`${t("Post view")}: ${activeLabel}`}
        className="font-normal data-popup-open:bg-hover pointer-coarse:min-w-11"
      >
        <CurrentIcon className="size-3.5" aria-hidden="true" />
        <span className="@max-md/toolbar:sr-only">
          <MorphingText value={activeLabel} locale={language} />
        </span>
        <ChevronDown className="size-3" aria-hidden="true" />
      </Button>
    ),
    content: (close) => (
      <>
        <ChoiceList
          label={t("Post view")}
          value={value}
          options={POST_COLLECTION_MODES.map((mode) => {
            const Icon = POST_VIEW_OPTIONS[mode].icon;
            return {
              value: mode,
              label: postViewLabel(mode, t),
              icon: <Icon className="size-3.75" aria-hidden="true" />,
            };
          })}
          onSelect={(mode) => {
            onChange(mode);
            close();
          }}
        />
        {settings}
      </>
    ),
  };
}

export const PostsToolbar = React.memo(function PostsToolbar({
  searchable,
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
  const { t, tStatus } = useI18n();
  const viewPanel = usePostViewPanel(
    viewMode,
    onViewModeChange,
    viewMode === "grid" ? (
      <GridColumnStepper columns={columns} onColumnsChange={onColumnsChange} />
    ) : viewMode === "table" ? (
      <TableColumnChecklist hiddenColumns={hiddenColumns} onToggleColumn={onToggleColumn} />
    ) : null,
  );
  const activeCount =
    Number(statusFilter.length > 0) +
    Number(platformFilter.length > 0) +
    Number(profileFilter.length > 0) +
    Number(dateFilter !== "all");
  const profileLabel =
    profileFilter.length > 1
      ? t("{count} Brand Profiles", { count: profileFilter.length })
      : brandProfileFilterLabel(profileFilter[0] ?? null, brandProfiles, t);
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
      <TopToolbar className="max-sm:py-1.5">
        {searchable ? (
          <>
            <TopToolbarSearch
              key="search"
              value={searchQuery}
              onChange={onSearchChange}
              placeholder={t("Search posts...")}
            />
            <TopToolbarFilters
              key="filters"
              label={viewMode === "grid" ? t("Filter & Sort") : t("Filter")}
              className="ml-auto"
              beside={viewPanel}
              activeCount={activeCount}
              onClearAll={reset}
              options={
                viewMode !== "calendar" && (
                  <>
                    {viewMode === "grid" && (
                      <TopToolbarOption label={t("Sort")}>
                        <SegmentedControl
                          options={SORT_OPTIONS}
                          value={sortKey === "date-asc" ? "date-asc" : "date-desc"}
                          onChange={(key) => onSortChange(key)}
                          label={t("Sort")}
                          renderOption={(key) => (key === "date-desc" ? t("Newest") : t("Oldest"))}
                        />
                      </TopToolbarOption>
                    )}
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
                  </>
                )
              }
              fields={[
                {
                  id: "platform",
                  label: t("Platform"),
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
                  control: (
                    <TopToolbarChecklist
                      options={STATUS_OPTIONS.map((status) => ({
                        value: status,
                        label: tStatus(status),
                      }))}
                      selected={(status) => statusFilter.includes(status)}
                      onToggle={(status) =>
                        onStatusChange(
                          statusFilter.includes(status)
                            ? statusFilter.filter((value) => value !== status)
                            : [...statusFilter, status],
                        )
                      }
                    />
                  ),
                },
                {
                  id: "date",
                  label: t("Publish date"),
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
          </>
        ) : (
          <MorphPopover key="view" className="ml-auto" panels={[viewPanel]} />
        )}
      </TopToolbar>
    </>
  );
});
