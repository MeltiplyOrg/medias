import { errorMessage } from "@medias/domain";
import { useCallback, useState } from "react";
import { AlertCircle, Link2, Loader2 } from "lucide-react";
import { Alert } from "@medias/ui/alert";
import { StandalonePage, StandalonePanel } from "@medias/ui/standalone-page";
import { BrandMark } from "@medias/ui/brand-mark";
import { AccountPicker, ProfilePicker } from "@/components/channels/channel-assignment-pickers";
import { Button } from "@medias/ui/button";
import { MeasuredSkeleton } from "@medias/ui/measured-skeleton";
import { PlatformIcon } from "@/components/primitives/platform-icon";
import { useWorkspace } from "@/context/workspace.context";
import { useSessionScope } from "@/hooks/use-session-scope";
import { useI18n } from "@/lib/i18n";
import { ApiError } from "@/lib/api";
import { apiErrorCode, userFacingErrorMessage } from "@/lib/frontend-errors";
import { platformDisplayName } from "@/lib/platforms";
import {
  useCancelOAuthSelection,
  useConfirmOAuthSelection,
  useOAuthSelection,
} from "@/lib/queries";

export interface ChannelAssignmentProps {
  selectionId: string;
  onClose: () => void;
  onSuccess: () => void;
}

function ChannelAssignmentContent({ selectionId, onClose, onSuccess }: ChannelAssignmentProps) {
  const { t, language } = useI18n();
  const scope = useSessionScope();
  const { brandProfiles, integrations, isLoading: workspaceLoading } = useWorkspace();

  const selectionQuery = useOAuthSelection(scope, selectionId, true);
  const confirmMutation = useConfirmOAuthSelection(scope);
  const cancelMutation = useCancelOAuthSelection(scope);

  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const isSubmitting = confirmMutation.isPending || cancelMutation.isPending;
  const selection = selectionQuery.data;
  const platform = selection?.platform;
  const platformName = platform ? platformDisplayName(platform) : null;
  const selectionUnavailable =
    selectionQuery.error instanceof ApiError && selectionQuery.error.status === 404;

  const effectiveAccountId =
    selectedAccountId ??
    (selection?.accounts.length === 1 ? (selection.accounts[0]?.id ?? null) : null);

  const channelByProfile: Record<string, (typeof integrations)[number]> = {};
  let existingOwnerId: string | undefined;
  if (platform) {
    for (const integration of integrations) {
      if (integration.platform.toLowerCase() === platform.toLowerCase()) {
        channelByProfile[integration.brand_profile_id] = integration;
        if (integration.platform_user_id === effectiveAccountId) {
          existingOwnerId = integration.brand_profile_id;
        }
      }
    }
  }
  const isProfileAvailable = (profileId: string) => {
    if (existingOwnerId) return profileId === existingOwnerId;
    return !channelByProfile[profileId];
  };
  const eligibleProfiles = brandProfiles.filter((profile) => isProfileAvailable(profile.id));
  const selectedProfile =
    selectedProfileId && eligibleProfiles.some((profile) => profile.id === selectedProfileId)
      ? selectedProfileId
      : null;

  const handleConfirm = useCallback(() => {
    if (!effectiveAccountId || !selectedProfile || workspaceLoading || isSubmitting) return;
    setActionError(null);
    confirmMutation.mutate(
      {
        selectionId,
        input: { account_id: effectiveAccountId, brand_profile_id: selectedProfile },
      },
      {
        onSuccess: () => {
          onSuccess();
        },
        onError: (err) => {
          if (apiErrorCode(err) === "not_found" && err instanceof ApiError && err.status === 404) {
            setActionError(
              err.details.some((detail) => detail.field === "brand_profile")
                ? t(
                    "That Brand Profile is no longer available. Choose another active Brand Profile or create a new one.",
                  )
                : t(
                    "The connection setup expired or is no longer available. Start connecting the Channel again.",
                  ),
            );
            return;
          }
          setActionError(userFacingErrorMessage(err, language));
        },
      },
    );
  }, [
    effectiveAccountId,
    selectedProfile,
    workspaceLoading,
    isSubmitting,
    confirmMutation,
    selectionId,
    onSuccess,
    language,
    t,
  ]);

  const handleCancel = useCallback(() => {
    if (isSubmitting) return;
    if (selectionUnavailable) {
      onClose();
      return;
    }
    setActionError(null);
    cancelMutation.mutate(selectionId, {
      onSuccess: onClose,
      onError: (error) => {
        if (error instanceof ApiError && error.status === 404) {
          onClose();
          return;
        }
        setActionError(
          errorMessage(error, t("We could not complete that request. Try again in a moment.")),
        );
      },
    });
  }, [isSubmitting, selectionUnavailable, cancelMutation, selectionId, onClose, t]);

  const blocked =
    !effectiveAccountId ||
    !selectedProfile ||
    isSubmitting ||
    workspaceLoading ||
    selectionQuery.isLoading ||
    selectionQuery.isError ||
    !selection ||
    selection.accounts.length === 0;

  return (
    <StandalonePanel
      size="md"
      brand={false}
      eyebrow={<ConnectionMarks platform={platform} platformName={platformName} />}
      title={
        platformName ? t("Connect {platform}", { platform: platformName }) : t("Connect a Channel")
      }
      description={t("Choose the Channel and the Brand Profile that should own it.")}
    >
      <AccountPicker
        selectionId={selectionId}
        accounts={selection?.accounts ?? []}
        platformName={platformName}
        selectedId={effectiveAccountId}
        loading={selectionQuery.isLoading}
        error={selectionQuery.error}
        unavailable={selectionUnavailable}
        disabled={isSubmitting}
        onSelect={(id) => {
          setSelectedAccountId(id);
          setActionError(null);
        }}
      />
      <ProfilePicker
        selectionId={selectionId}
        brandProfiles={brandProfiles}
        eligibleProfiles={eligibleProfiles}
        platformName={platformName}
        selectedId={selectedProfile}
        loading={workspaceLoading}
        disabled={isSubmitting}
        canReconnect={(profileId) =>
          effectiveAccountId !== null &&
          channelByProfile[profileId]?.platform_user_id === effectiveAccountId
        }
        onSelect={(id) => {
          setSelectedProfileId(id);
          setActionError(null);
        }}
      />
      {actionError ? (
        <Alert variant="destructive">
          <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
          <p className="text-xs">{actionError}</p>
        </Alert>
      ) : null}
      <footer className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
        <Button
          variant="outline"
          type="button"
          onClick={handleCancel}
          disabled={isSubmitting}
          className="w-full sm:w-auto"
        >
          {selectionUnavailable ? t("Close") : t("Cancel")}
        </Button>
        <Button
          type="button"
          onClick={handleConfirm}
          disabled={blocked}
          className="w-full sm:w-auto"
        >
          {confirmMutation.isPending ? (
            <span className="flex items-center gap-1.5">
              <Loader2 className="size-3 animate-spin" aria-hidden="true" />
              {t("Connecting…")}
            </span>
          ) : (
            t("Connect Channel")
          )}
        </Button>
      </footer>
    </StandalonePanel>
  );
}

function ConnectionMarks({
  platform,
  platformName,
}: {
  platform: string | undefined;
  platformName: string | null;
}) {
  const { t } = useI18n();
  return (
    <div className="flex items-center justify-center gap-5 pb-2">
      <span role="img" aria-label="Medias" className="flex size-16 items-center justify-center">
        <BrandMark className="size-12" />
      </span>
      <Link2 className="size-6 shrink-0 text-ink-3" aria-hidden="true" />
      {platform ? (
        <span
          role="img"
          aria-label={platformName ?? platform}
          className="flex size-16 items-center justify-center"
        >
          <PlatformIcon provider={platform} className="size-12" />
        </span>
      ) : (
        <MeasuredSkeleton
          label={t("Loading channel connection…")}
          sample={<span className="block size-16 rounded-full bg-muted" />}
        />
      )}
    </div>
  );
}

export function ChannelAssignment({
  selectionId,
  onClose,
  onSuccess,
}: ChannelAssignmentProps): React.ReactElement {
  return (
    <StandalonePage>
      <ChannelAssignmentContent selectionId={selectionId} onClose={onClose} onSuccess={onSuccess} />
    </StandalonePage>
  );
}
