import { useContext, useEffect, useState } from "react";
import { IslandContext } from "@/components/layout/island-context";
import { DestinationSelector } from "@/components/workspace/destination-selector";
import { useSessionScope } from "@/hooks/use-session-scope";
import type { WorkspaceView } from "@/lib/navigation";
import { ChannelTabs, SHARED_TAB } from "./channel-tabs";
import { ComposerActionBar, ComposerSubmit } from "./composer-action-bar";
import { ComposerFeedback } from "./composer-feedback";
import { IslandPreview } from "./island-preview";
import { LeaveDialog } from "./leave-dialog";
import { DraftDirtyContext } from "./draft-dirty-context";
import { PublishingSection } from "./publishing-section";
import { useComposer } from "./use-composer";
import type { ComposerQueueSeed } from "./use-composer-schedule";
import { useLeaveGuard, type LeaveGuard } from "./use-leave-guard";
import { usePhoneViewport } from "./use-phone-viewport";

export interface ComposerProps {
  initialPostId?: string;
  initialDate?: Date | string;
  initialQueue?: ComposerQueueSeed;
  onPostSuccess?: () => void;
  onNavigate?: (view: WorkspaceView, options?: { search?: string }) => void;
}

type ComposerModel = ReturnType<typeof useComposer>;

function DestinationColumn({ model, guard }: { model: ComposerModel; guard: LeaveGuard }) {
  const { identity, status, targets, schedule } = model.state;
  return (
    <div className="relative flex min-w-0 flex-col gap-3 @4xl:min-h-0 @4xl:w-85 @4xl:shrink-0 @4xl:overflow-y-auto @4xl:pt-4">
      <DestinationSelector
        brandProfiles={targets.brandProfiles}
        accounts={targets.accounts}
        selectedChannelIds={targets.selectedChannelIds}
        onChannelToggle={targets.toggleChannelSelection}
        onNavigate={guard.requestNavigate}
        selectedProfileIds={targets.selectedProfileIds}
        onProfilesChange={(ids) => {
          if (ids.length > 0) identity.adoptOwnerProfileId(ids[0]);
          targets.setSelectedProfileIds(ids);
          status.markDirty();
        }}
      />
      <PublishingSection
        schedule={schedule}
        profileCount={targets.selectedProfileIds.length}
        membership={identity.postQuery.data?.queue_membership}
        markDirty={status.markDirty}
        onManageQueues={() => guard.requestNavigate("queues")}
      />
    </div>
  );
}

function composerAvailability({ state, recovery }: ComposerModel, isSignedIn: boolean) {
  const { postId, hydratedPostId, ownerProfileId, postQuery } = state.identity;
  const postLoadError = postQuery.error;
  const isPostLoading = postId !== null && !postQuery.data && !postLoadError;
  const profileMismatch =
    postQuery.data !== undefined &&
    ownerProfileId !== null &&
    postQuery.data.brand_profile_id !== ownerProfileId;
  const isInitializing =
    !postLoadError &&
    (isPostLoading || (postId !== null && hydratedPostId !== postId) || recovery.isRestorePending);
  const submitBlocked =
    state.outcome.isSubmitting ||
    isInitializing ||
    Boolean(postLoadError) ||
    !isSignedIn ||
    ownerProfileId === null ||
    profileMismatch;
  return { profileMismatch, isInitializing, submitBlocked };
}

function SubmitControl({
  model,
  docked,
  blocked,
}: {
  model: ComposerModel;
  docked: boolean;
  blocked: boolean;
}) {
  const { state, channels, submit } = model;
  const { publishMode, scheduleDate } = state.schedule;
  return (
    <ComposerSubmit
      docked={docked}
      publishMode={publishMode}
      postId={state.identity.postId}
      profileCount={state.targets.selectedProfileIds.length}
      disabled={
        blocked ||
        (publishMode !== "draft" && channels.providerErrors.length > 0) ||
        (publishMode === "schedule" && !scheduleDate)
      }
      isSubmitting={state.outcome.isSubmitting}
      providerError={channels.providerErrors[0]}
      onSubmit={() => void submit(publishMode)}
    />
  );
}

export type { ComposerQueueSeed };

export function Composer({
  initialPostId,
  initialDate,
  initialQueue,
  onPostSuccess,
  onNavigate,
}: ComposerProps) {
  const { isSignedIn } = useSessionScope();
  const model = useComposer({ initialPostId, initialDate, initialQueue, onPostSuccess });
  const { state, channels, recovery, submit } = model;
  const { status, outcome } = state;
  const guard = useLeaveGuard({
    onNavigate,
    blocked: status.isDirty && !recovery.functionalConsent,
    saveDraft: () => submit("draft"),
  });
  const reportDirty = useContext(DraftDirtyContext);
  useEffect(() => {
    reportDirty?.(status.isDirty);
    return () => reportDirty?.(false);
  }, [reportDirty, status.isDirty]);
  const { profileMismatch, isInitializing, submitBlocked } = composerAvailability(
    model,
    isSignedIn,
  );
  const busy = isInitializing || outcome.isSubmitting;
  const [pickedTab, setPickedTab] = useState(SHARED_TAB);
  const activeTab = channels.drafts.some((draft) => draft.channel.id === pickedTab)
    ? pickedTab
    : SHARED_TAB;

  const phone = usePhoneViewport();
  const docked = useContext(IslandContext) !== null && phone;
  const submitButton = <SubmitControl model={model} docked={docked} blocked={submitBlocked} />;

  return (
    <fieldset
      disabled={busy}
      aria-busy={busy}
      className="@container flex min-w-0 grow flex-col gap-3 lg:min-h-0"
    >
      <ComposerFeedback {...state} profileMismatch={profileMismatch} />

      <div className="flex min-w-0 grow flex-col gap-3 @4xl:min-h-0 @4xl:flex-1 @4xl:flex-row @4xl:items-stretch">
        <div className="flex min-w-0 flex-1 flex-col @4xl:min-h-0">
          <ChannelTabs
            state={state}
            channels={channels}
            active={activeTab}
            onSelect={setPickedTab}
          />
        </div>
        <DestinationColumn model={model} guard={guard} />
      </div>

      <ComposerActionBar
        savedAt={status.savedAt}
        isDirty={status.isDirty}
        functionalConsent={recovery.functionalConsent}
        submit={submitButton}
        docked={docked}
      />

      <LeaveDialog guard={guard} />
      <IslandPreview
        drafts={channels.drafts}
        sharedContent={state.content.sharedContent}
        attachments={state.attachments.attachments}
        channelId={activeTab}
        onChannelChange={setPickedTab}
        action={docked ? submitButton : undefined}
      />
    </fieldset>
  );
}
