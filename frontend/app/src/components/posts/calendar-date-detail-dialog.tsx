import React from "react";
import { CalendarDays, Edit3, Trash2, Plus, Info } from "lucide-react";
import { Button } from "@meltiply/ui/button";
import { Card } from "@meltiply/ui/card";
import { Empty, EmptyDescription } from "@meltiply/ui/empty";
import { MorphingText } from "@meltiply/ui/morphing-text";
import { SelectionCheckbox } from "@meltiply/ui/input";
import {
  CenterDialog,
  CenterDialogContent,
  CenterDialogHeader,
  CenterDialogTitle,
  CenterDialogDescription,
  CenterDialogFooter,
} from "@meltiply/ui/center-dialog";
import { MediaPreview } from "@/components/media/media-preview";
import { PlatformIcon } from "@/components/primitives/platform-icon";
import { StatusBadge } from "./status-badge";
import { Trans, useI18n } from "@/lib/i18n";
import { useLatchedValue } from "@meltiply/ui/use-latched-value";
import {
  normalizePostStatus,
  resolveRowCaption,
  resolveRowPreviewAttachment,
  resolveRowProviders,
} from "./posts-helpers";
import type { PostRow, PostSelectionProps } from "./types";

export interface CalendarDateDetailDialogProps extends PostSelectionProps {
  selectedDate: Date | null;
  posts: PostRow[];
  canMutate: boolean;
  canSchedule: boolean;
  onClose: () => void;
  onEdit: (postId: string) => void;
  onDelete: (postId: string) => void;
  onScheduleNew: () => void;
  onViewDetails: (postId: string) => void;
}

function CalendarPostPreview({
  preview,
}: {
  preview: NonNullable<ReturnType<typeof resolveRowPreviewAttachment>>;
}): React.ReactElement {
  return (
    <div className="size-14 rounded-control overflow-hidden shrink-0 border border-line bg-surface flex items-center justify-center">
      <MediaPreview
        assetId={preview.asset_id}
        assetType={preview.asset.asset_type}
        enabled={preview.asset.status === "ready"}
        alt=""
        className="size-full object-cover"
        empty={<Info className="size-4 text-ink-3" />}
      />
    </div>
  );
}

export const CalendarDateDetailDialog = React.memo(function CalendarDateDetailDialog({
  selectedDate: liveDate,
  posts: livePosts,
  canMutate,
  canSchedule,
  onClose,
  onEdit,
  onDelete,
  onScheduleNew,
  onViewDetails,
  selectedIds,
  onToggleSelection,
  onSetSelection,
  selectionDisabled,
  canSelect,
}: CalendarDateDetailDialogProps) {
  const { t, language } = useI18n();
  const selectedDate = useLatchedValue(liveDate);
  const posts = useLatchedValue(liveDate ? livePosts : null) ?? livePosts;
  const selectableIds = (canSelect ? posts.filter(canSelect) : posts).map((row) => row.id);
  const allDaySelected =
    selectableIds.length > 0 && selectableIds.every((id) => selectedIds.has(id));
  return (
    <CenterDialog open={liveDate !== null} onOpenChange={(open) => !open && onClose()}>
      <CenterDialogContent closeLabel={t("Close")} className="sm:max-w-2xl">
        <CenterDialogHeader>
          <CenterDialogTitle className="flex items-center gap-2 text-lg">
            <CalendarDays className="size-5 text-accent" />
            {t("Posts for")}{" "}
            {selectedDate?.toLocaleString(language, {
              month: "long",
              day: "numeric",
              year: "numeric",
            })}
          </CenterDialogTitle>
          <CenterDialogDescription>
            <Trans
              message="{count} post(s) scheduled or published on this date."
              values={{ count: <MorphingText value={posts.length} locale={language} /> }}
            />
          </CenterDialogDescription>
        </CenterDialogHeader>

        <div className="flex flex-col gap-3 py-3">
          {selectableIds.length > 0 && (
            <div className="flex items-center gap-2">
              <SelectionCheckbox
                label={t("Select all posts for this day")}
                checked={allDaySelected}
                disabled={selectionDisabled}
                onChange={() => onSetSelection(selectableIds, !allDaySelected)}
              />
              <span className="text-xs font-medium text-ink-2 select-none">
                {t("Select all posts")}
              </span>
            </div>
          )}
          {posts.length === 0 ? (
            <Empty className="min-h-36 p-6">
              <EmptyDescription>
                {t(
                  "Nothing is scheduled to publish on this day. Unscheduled drafts do not appear in Calendar.",
                )}
              </EmptyDescription>
            </Empty>
          ) : (
            posts.map((row) => {
              const preview = resolveRowPreviewAttachment(row);
              const rawStatus = normalizePostStatus(row);
              const providers = resolveRowProviders(row);

              return (
                <Card key={row.id} className="bg-page p-3 flex flex-col gap-2.5 shadow-none">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex flex-1 min-w-0 items-start gap-2.5">
                      <SelectionCheckbox
                        label={t("Select post")}
                        checked={selectedIds.has(row.id)}
                        disabled={selectionDisabled || !(canSelect?.(row) ?? true)}
                        onChange={() => onToggleSelection(row.id)}
                        className="mt-0.5 pointer-coarse:-mt-2.5"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <StatusBadge status={rawStatus} />
                          <div className="flex items-center gap-1">
                            {providers.map((p) => (
                              <PlatformIcon
                                key={`${row.id}-${p}`}
                                provider={p}
                                className="size-3.5"
                              />
                            ))}
                          </div>
                        </div>
                        <p className="text-sm font-medium text-ink line-clamp-2">
                          {resolveRowCaption(row) || t("Untitled post")}
                        </p>
                      </div>
                    </div>

                    {preview && <CalendarPostPreview preview={preview} />}
                  </div>
                  <div className="flex items-center justify-end gap-2 pt-1">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => onViewDetails(row.id)}
                      className="gap-1"
                    >
                      <Info className="size-3" />
                      {t("Details")}
                    </Button>
                    {canMutate && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => onEdit(row.id)}
                        className="gap-1"
                      >
                        <Edit3 className="size-3" />
                        {t("Edit")}
                      </Button>
                    )}
                    {(canSelect?.(row) ?? true) && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => onDelete(row.id)}
                        className="text-destructive border-destructive/30 hover:bg-destructive/10"
                      >
                        <Trash2 className="size-3" />
                        {t("Delete")}
                      </Button>
                    )}
                  </div>
                </Card>
              );
            })
          )}
        </div>

        <CenterDialogFooter className="flex items-center justify-between sm:justify-between w-full">
          <Button variant="outline" onClick={onClose}>
            {t("Close")}
          </Button>
          {canSchedule && (
            <Button variant="default" onClick={onScheduleNew}>
              <Plus className="size-4" />
              {t("Schedule post for this date")}
            </Button>
          )}
        </CenterDialogFooter>
      </CenterDialogContent>
    </CenterDialog>
  );
});
