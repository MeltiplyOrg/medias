import { useCallback } from "react";
import type { BrandProfile, PlatformAccount } from "@/types";
import type { WorkspaceView } from "@/lib/navigation";
import {
  BrandProfileFilterSelect,
  brandProfileFilterLabel,
} from "@/components/workspace/brand-profile-select";
import { TopToolbarButton } from "@/components/primitives/top-toolbar-button";

import { Button } from "@medias/ui/button";
import { ChannelAvatar } from "@/components/channels/channel-avatar";
import { PlatformIcon } from "@/components/primitives/platform-icon";
import { formatUsername } from "@/lib/format";
import { platformAccountName, platformAccountUnavailableReason } from "@/lib/platform-accounts";
import { MorphingText } from "@medias/ui/morphing-text";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@medias/ui/tooltip";
import { Check, Share2, Plus } from "lucide-react";
import { platformDisplayName } from "@/lib/platforms";
import { cn } from "@medias/ui/utils";
import { Trans, useI18n } from "@/lib/i18n";

export interface DestinationSelectorProps {
  brandProfiles: BrandProfile[];
  accounts: PlatformAccount[];
  selectedChannelIds: string[];
  onChannelToggle: (channelId: string) => void;
  selectedProfileIds: string[];
  onProfilesChange: (ids: string[]) => void;
  onNavigate?: (view: WorkspaceView, options?: { search?: string }) => void;
  onAddChannel?: () => void;
}

export function DestinationSelector({
  brandProfiles,
  accounts,
  selectedChannelIds,
  onChannelToggle,
  selectedProfileIds,
  onProfilesChange,
  onNavigate,
  onAddChannel,
}: DestinationSelectorProps) {
  const { t, language } = useI18n();

  const handleAddChannel = useCallback(() => {
    if (onAddChannel) {
      onAddChannel();
      return;
    }
    onNavigate?.("channels", { search: "?tab=add" });
  }, [onAddChannel, onNavigate]);

  const profileIds = new Set(selectedProfileIds);
  const displayedChannels = accounts.filter((channel) => profileIds.has(channel.brand_profile_id));
  const groupedChannels = new Map<string, PlatformAccount[]>();
  for (const channel of displayedChannels) {
    const provider = channel.platform.toLowerCase();
    const group = groupedChannels.get(provider);
    if (group) group.push(channel);
    else groupedChannels.set(provider, [channel]);
  }
  const profileNames = new Map(brandProfiles.map((profile) => [profile.id, profile.name]));
  const selectedChannelIdSet = new Set(selectedChannelIds);
  const selectedCount = displayedChannels.filter((ch) => selectedChannelIdSet.has(ch.id)).length;

  const profileLabel =
    selectedProfileIds.length > 1
      ? t("{count} Brand Profiles", { count: selectedProfileIds.length })
      : selectedProfileIds.length === 1
        ? brandProfileFilterLabel(selectedProfileIds[0], brandProfiles, t)
        : t("Choose Brand Profiles");

  return (
    <TooltipProvider>
      <section
        aria-label={t("Destinations")}
        className="flex shrink-0 flex-col gap-3 rounded-card border border-line-soft bg-surface p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <Share2 className="size-3.5 shrink-0 text-ink-3" aria-hidden="true" />
            <h3 className="text-(length:--font-size-ui) font-semibold text-ink">
              {t("Destinations")}
            </h3>
            <span className="rounded-chip bg-hover-2 px-1.5 text-(length:--font-size-micro) text-ink-3">
              <Trans
                message="{count} selected"
                values={{ count: <MorphingText value={selectedCount} locale={language} /> }}
              />
            </span>
          </div>
          {displayedChannels.length > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleAddChannel}
              className="gap-1.5 text-(length:--font-size-control)"
            >
              <Plus className="size-3.5" />
              <span>{t("Add Channel")}</span>
            </Button>
          )}
        </div>

        <BrandProfileFilterSelect
          value={selectedProfileIds}
          onValueChange={onProfilesChange}
          brandProfiles={brandProfiles}
          unresolvedProfileIds={selectedProfileIds}
          includeAggregate={false}
          trigger={<TopToolbarButton label={profileLabel} className="w-full" />}
        />
        {selectedProfileIds.length > 1 && (
          <p className="text-(length:--font-size-micro) leading-relaxed text-ink-3">
            {t(
              "Creates one independent Post per selected Brand Profile. Media is copied into each profile.",
            )}
          </p>
        )}

        {displayedChannels.length === 0 ? (
          <div className="flex flex-col items-center gap-2.5 rounded-control border border-dashed border-line px-3 py-4 text-center">
            <p className="text-(length:--font-size-ui) text-ink-3">
              {selectedProfileIds.length === 0
                ? t("Choose Brand Profiles to see their channels.")
                : t("No social channels connected for the selected profiles.")}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleAddChannel}
              className="gap-1.5 text-(length:--font-size-control)"
            >
              <Plus className="size-3.5" />
              <span>{t("Connect a channel")}</span>
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {[...groupedChannels].map(([provider, channels]) => (
              <section
                key={provider}
                aria-label={platformDisplayName(provider)}
                className="flex flex-col gap-0.5"
              >
                <h4 className="flex items-center gap-2 border-b border-line-soft pb-1.5 text-xs font-semibold text-ink-2">
                  <PlatformIcon provider={provider} className="size-3.5" />
                  {platformDisplayName(provider)}
                  <span className="ml-auto font-normal text-ink-3">{channels.length}</span>
                </h4>
                {channels.map((channel: PlatformAccount) => {
                  const connectionUnavailableReason = platformAccountUnavailableReason(channel);
                  const unavailableReason =
                    connectionUnavailableReason ??
                    (channel.capabilities.publish === false
                      ? t("Publishing is not available for this channel.")
                      : null);
                  const isAvailable = unavailableReason === null;
                  const isSelected = selectedChannelIdSet.has(channel.id);
                  const channelName = platformAccountName(channel);
                  const username = formatUsername(channel.username);
                  const profileName =
                    profileNames.get(channel.brand_profile_id) ?? t("Unknown profile");
                  const identity = (
                    <>
                      <span aria-hidden="true" className="shrink-0">
                        <ChannelAvatar
                          provider={channel.platform}
                          channelName={channelName}
                          picture={channel.avatar_url}
                        />
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col items-start">
                        <span className="w-full truncate text-left font-medium">{channelName}</span>
                        <span className="w-full truncate text-left text-(length:--font-size-micro) opacity-70">
                          <span className="sr-only">{platformDisplayName(channel.platform)} </span>
                          {username ? `${username} · ${profileName}` : profileName}
                        </span>
                      </span>
                    </>
                  );

                  if (!isAvailable) {
                    return (
                      <Tooltip key={channel.id}>
                        <TooltipTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-disabled="true"
                            onClick={(event) => event.preventDefault()}
                            className="h-auto w-full cursor-not-allowed justify-start gap-2.5 rounded-control px-2 py-1.5 text-(length:--font-size-control) font-normal text-ink-3 hover:bg-transparent hover:text-ink-3 active:bg-transparent"
                          >
                            {identity}
                            <span className="flex shrink-0 items-center gap-1 text-(length:--font-size-micro) text-red">
                              {channel.connection_status === "revoked"
                                ? t("Disabled")
                                : connectionUnavailableReason
                                  ? t("Expired")
                                  : t("Unavailable")}
                            </span>
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>
                          <p>{unavailableReason ?? t("Channel is unavailable")}</p>
                        </TooltipContent>
                      </Tooltip>
                    );
                  }

                  return (
                    <Button
                      key={channel.id}
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-pressed={isSelected}
                      onClick={() => onChannelToggle(channel.id)}
                      className={cn(
                        "h-auto w-full justify-start gap-2.5 rounded-control px-2 py-1.5 text-(length:--font-size-control) font-normal",
                        isSelected
                          ? "bg-accent-tint text-accent-ink hover:bg-accent-tint hover:text-accent-ink"
                          : "text-ink-2 hover:bg-hover hover:text-ink",
                      )}
                    >
                      {identity}
                      <span
                        aria-hidden="true"
                        className={cn(
                          "flex size-3.5 shrink-0 items-center justify-center",
                          isSelected ? "text-accent-ink" : "text-ink-3",
                        )}
                      >
                        {isSelected && <Check className="size-3.5" />}
                      </span>
                    </Button>
                  );
                })}
              </section>
            ))}
          </div>
        )}
      </section>
    </TooltipProvider>
  );
}
