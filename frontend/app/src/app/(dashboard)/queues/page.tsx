import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { CalendarClock, Plus } from "lucide-react";
import { Alert } from "@medias/ui/alert";
import { Button } from "@medias/ui/button";
import { DynamicIslandSwap } from "@medias/ui/dynamic-island";
import { Empty, EmptyDescription, EmptyIcon } from "@medias/ui/empty";
import { MeasuredSkeleton } from "@medias/ui/measured-skeleton";
import { CreateSlot } from "@medias/ui/create-slot";
import { Tabs, TabsContent } from "@medias/ui/tabs";
import { LoadError } from "@/components/layout/load-error";
import {
  ChoiceMenu,
  IslandAction,
  PageIsland,
  type IslandChoice,
} from "@/components/layout/page-island";
import { useSmoothScrollContainer } from "@/components/layout/smooth-scroll";
import { WorkspaceSurface } from "@/components/layout/workspace-surface";
import { QueueConfirm, type QueueConfirmation } from "@/components/queues/queue-confirm";
import { QueueEditor } from "@/components/queues/queue-editor";
import { QueueTabs } from "@/components/queues/queue-tabs";
import { QueueView } from "@/components/queues/queue-view";
import { useQueueSelection } from "@/components/queues/use-queue-selection";
import { useWorkspace } from "@/context/workspace.context";
import { userFacingErrorMessage } from "@/lib/frontend-errors";
import { useI18n } from "@/lib/i18n";
import type { PublishingQueue } from "@/types";

type Selection = ReturnType<typeof useQueueSelection>;

function QueueLayoutSample() {
  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <span className="block h-8 w-36 rounded-full bg-muted" />
        <span className="block h-8 w-36 rounded-full bg-muted" />
      </div>
      <div className="h-32 rounded-card bg-muted" />
      {[0, 1, 2].map((key) => (
        <div key={key} className="h-18 rounded-card bg-muted" />
      ))}
    </div>
  );
}

function useSwapDirection(index: number): 1 | -1 {
  const [last, setLast] = useState<{ index: number; direction: 1 | -1 }>({ index, direction: 1 });
  if (last.index !== index) setLast({ index, direction: index > last.index ? 1 : -1 });
  return last.direction;
}

function useQueueDialogs(selection: Selection) {
  const [editor, setEditor] = useState<{
    queue: PublishingQueue | null;
    key: string;
    brandProfileId: string;
    open: boolean;
  } | null>(null);
  const [confirm, setConfirm] = useState<{
    confirmation: QueueConfirmation;
    key: string;
    open: boolean;
  } | null>(null);
  const openEditor = (queue: PublishingQueue | null, brandProfileId: string) =>
    setEditor({ queue, brandProfileId, key: crypto.randomUUID(), open: true });
  const closeEditor = () => setEditor((current) => current && { ...current, open: false });
  const ask = (confirmation: QueueConfirmation) =>
    setConfirm({ confirmation, key: crypto.randomUUID(), open: true });
  const elements = (
    <>
      {editor && (
        <QueueEditor
          key={editor.key}
          queue={editor.queue}
          brandProfileId={editor.brandProfileId}
          open={editor.open}
          onSaved={closeEditor}
          onOpenChange={(open) => !open && closeEditor()}
          onDelete={(queue) => {
            closeEditor();
            ask({ kind: "delete", queue });
          }}
        />
      )}
      {confirm && (
        <QueueConfirm
          key={confirm.key}
          confirmation={confirm.confirmation}
          open={confirm.open}
          onClose={() => setConfirm((current) => current && { ...current, open: false })}
          onDeleted={(queueId) => {
            if (selection.selected?.id === queueId) selection.select(null, true);
          }}
        />
      )}
    </>
  );
  return { openEditor, ask, elements };
}

interface CreateQueue {
  onClick?: () => void;
  choices?: readonly IslandChoice[];
}

function CreateQueueSlot({ layout, create }: { layout: "row" | "pill"; create: CreateQueue }) {
  const { t } = useI18n();
  return (
    <ChoiceMenu choices={create.choices} side="bottom">
      <CreateSlot layout={layout} label={t("Create new Queue")} onClick={create.onClick} />
    </ChoiceMenu>
  );
}

function QueueWorkspace({
  selection,
  selected,
  onEdit,
  onAsk,
  create,
}: {
  selection: Selection;
  selected: PublishingQueue;
  onEdit?: (queue: PublishingQueue) => void;
  onAsk: (confirmation: QueueConfirmation) => void;
  create?: CreateQueue;
}) {
  const { t } = useI18n();
  const { brandProfiles, setSelectedBrandProfileId } = useWorkspace();
  const direction = useSwapDirection(
    selection.queues.findIndex((queue) => queue.id === selected.id),
  );
  return (
    <Tabs value={selected.id} onValueChange={(queueId) => selection.select(queueId)}>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <QueueTabs queues={selection.queues} showProfile={selection.overview} />
        {create && <CreateQueueSlot layout="pill" create={create} />}
        {selection.groups
          .filter((group) => group.truncated)
          .map((group) => (
            <Button
              key={group.brandProfileId}
              variant="ghost"
              size="sm"
              aria-label={`${t("Load more Queues")} · ${
                brandProfiles.find((profile) => profile.id === group.brandProfileId)?.name ?? ""
              }`}
              onClick={() => setSelectedBrandProfileId(group.brandProfileId)}
            >
              {t("Load more Queues")}
            </Button>
          ))}
        {selection.loadMore && (
          <Button
            variant="ghost"
            size="sm"
            disabled={selection.loadingMore}
            onClick={selection.loadMore}
          >
            {t("Load more Queues")}
          </Button>
        )}
      </div>
      <TabsContent value={selected.id}>
        <DynamicIslandSwap id={selected.id} direction={direction} className="-mx-2">
          <div className="px-2 pb-1">
            <QueueView
              key={`${selected.id}:${selected.timezone}`}
              queue={selected}
              onEdit={onEdit && (() => onEdit(selected))}
              onRemove={(post) => onAsk({ kind: "remove", queue: selected, post })}
            />
          </div>
        </DynamicIslandSwap>
      </TabsContent>
    </Tabs>
  );
}

function QueueContent({
  selection,
  onEdit,
  onAsk,
  create,
}: {
  selection: Selection;
  onEdit?: (queue: PublishingQueue) => void;
  onAsk: (confirmation: QueueConfirmation) => void;
  create?: CreateQueue;
}) {
  const { t, language } = useI18n();
  const { canManageConfiguration, isLoading } = useWorkspace();
  const withoutProfile = !selection.activeProfileId && !selection.overview;
  if (withoutProfile ? isLoading : selection.loading)
    return <MeasuredSkeleton label={t("Loading Queues…")} sample={<QueueLayoutSample />} />;
  if (withoutProfile)
    return (
      <Alert>
        {t("No Brand Profiles yet. Ask a workspace admin to create one.")}
        {canManageConfiguration && (
          <Button asChild variant="outline" className="mt-3">
            <Link to="/channels">{t("Channels")}</Link>
          </Button>
        )}
      </Alert>
    );
  if (selection.error)
    return (
      <LoadError
        message={userFacingErrorMessage(selection.error, language)}
        onRetry={selection.retry}
      />
    );
  if (!selection.selected)
    return create ? (
      <CreateQueueSlot layout="row" create={create} />
    ) : (
      <Empty>
        <EmptyIcon>
          <CalendarClock className="size-5" aria-hidden="true" />
        </EmptyIcon>
        <EmptyDescription>{t("No Queues yet.")}</EmptyDescription>
      </Empty>
    );
  return (
    <QueueWorkspace
      selection={selection}
      selected={selection.selected}
      onEdit={onEdit}
      onAsk={onAsk}
      create={create}
    />
  );
}

export default function QueuesPage() {
  const { t } = useI18n();
  const { brandProfiles, canManageConfiguration } = useWorkspace();
  const scrollRef = useSmoothScrollContainer();
  const selection = useQueueSelection();
  const dialogs = useQueueDialogs(selection);
  const { activeProfileId, overview } = selection;
  const create: CreateQueue | undefined =
    canManageConfiguration && (activeProfileId || overview)
      ? {
          onClick: activeProfileId ? () => dialogs.openEditor(null, activeProfileId) : undefined,
          choices: overview
            ? brandProfiles.map((profile) => ({
                id: profile.id,
                label: profile.name,
                onSelect: () => dialogs.openEditor(null, profile.id),
              }))
            : undefined,
        }
      : undefined;
  return (
    <WorkspaceSurface title={t("Queues")}>
      {create && (
        <PageIsland>
          <IslandAction icon={Plus} label={t("Create Queue")} {...create} />
        </PageIsland>
      )}
      <div
        ref={scrollRef}
        data-yields-to-drawer=""
        className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain pb-island"
      >
        <div className="mx-auto w-full max-w-3xl space-y-3 px-4 py-4 sm:px-6">
          {selection.missingLinkedQueue && (
            <Alert role="alert" className="text-xs">
              {t("That linked Queue is no longer available. Showing the first Queue instead.")}
            </Alert>
          )}
          <QueueContent
            selection={selection}
            onEdit={
              canManageConfiguration
                ? (queue) => dialogs.openEditor(queue, queue.brand_profile_id)
                : undefined
            }
            onAsk={dialogs.ask}
            create={create}
          />
        </div>
      </div>
      {dialogs.elements}
    </WorkspaceSurface>
  );
}
