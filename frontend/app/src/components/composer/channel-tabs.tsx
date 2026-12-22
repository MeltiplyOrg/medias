import { useState } from "react";
import { Layers } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@medias/ui/tabs";
import { ChannelAvatar } from "@/components/channels/channel-avatar";
import { PlatformIcon } from "@/components/primitives/platform-icon";
import { useI18n } from "@/lib/i18n";
import { platformAccountName } from "@/lib/platform-accounts";
import { platformDisplayName } from "@/lib/platforms";
import { cn } from "@medias/ui/utils";
import { draftsByProvider, providerErrors, type ChannelDraft } from "./channel-drafts";
import { ChannelSection } from "./channel-section";
import { SharedContentSection } from "./shared-content-section";
import type { ChannelDraftModel } from "./use-channel-drafts";
import type { ComposerState } from "./use-composer-state";

export const SHARED_TAB = "all";

const BAR_CLASS =
  "h-auto w-full shrink-0 justify-start gap-1 overflow-x-auto rounded-card border border-line-soft bg-surface p-1";
const BAR_INDICATOR_CLASS = "inset-y-1 rounded-control bg-accent-tint shadow-none";
const PROVIDER_TAB_CLASS = "h-9 shrink-0 grow gap-1.5 px-3 data-selected:text-accent-ink";

function AttentionDot() {
  const { t } = useI18n();
  return (
    <>
      <span className="size-1.5 shrink-0 rounded-full bg-red" aria-hidden="true" />
      <span className="sr-only">{t("Needs attention")}</span>
    </>
  );
}

function ProviderChannels({
  drafts,
  state,
  channels,
  active,
  onSelect,
  needsAttention,
}: {
  drafts: readonly ChannelDraft[];
  state: ComposerState;
  channels: ChannelDraftModel;
  active: string;
  onSelect: (channelId: string) => void;
  needsAttention: (draft: ChannelDraft) => boolean;
}) {
  const { t } = useI18n();
  const distributions = state.identity.postQuery.data?.distributions ?? [];
  const profileNames = state.identity.profileNames;
  return (
    <Tabs value={active} onValueChange={onSelect} className="flex min-w-0 flex-col gap-3">
      {drafts.length > 1 && (
        <TabsList
          aria-label={platformDisplayName(drafts[0].channel.platform)}
          className={cn(BAR_CLASS, "@4xl:sticky @4xl:top-0 @4xl:z-10")}
          indicatorClassName={BAR_INDICATOR_CLASS}
        >
          {drafts.map((draft) => (
            <TabsTrigger
              key={draft.channel.id}
              value={draft.channel.id}
              className="h-12 shrink-0 gap-2 px-2.5 data-selected:text-accent-ink"
            >
              <span aria-hidden="true">
                <ChannelAvatar
                  provider={draft.channel.platform}
                  channelName={platformAccountName(draft.channel)}
                  picture={draft.channel.avatar_url}
                />
              </span>
              <span className="flex min-w-0 flex-col items-start">
                <span className="max-w-40 truncate">{platformAccountName(draft.channel)}</span>
                <span className="max-w-40 truncate text-(length:--font-size-micro) font-normal opacity-70">
                  {profileNames.get(draft.channel.brand_profile_id) ?? t("Unknown profile")}
                </span>
              </span>
              {needsAttention(draft) && <AttentionDot />}
            </TabsTrigger>
          ))}
        </TabsList>
      )}
      {drafts.map((draft) => (
        <TabsContent
          key={draft.channel.id}
          value={draft.channel.id}
          keepMounted
          className="mt-0 flex min-w-0 flex-col gap-3"
        >
          <ChannelSection
            draft={draft}
            distribution={distributions.find(
              (item) => item.platform_account_id === draft.channel.id,
            )}
            state={state}
            onChange={channels.changeOverride}
          />
        </TabsContent>
      ))}
    </Tabs>
  );
}

function ProviderTabsList({
  groups,
  needsAttention,
}: {
  groups: ReturnType<typeof draftsByProvider>;
  needsAttention: (draft: ChannelDraft) => boolean;
}) {
  const { t } = useI18n();
  return (
    <div className="sticky top-0 z-20 shrink-0 bg-canvas py-3 sm:pt-4 @4xl:static">
      <TabsList
        aria-label={t("Channels")}
        className={BAR_CLASS}
        indicatorClassName={BAR_INDICATOR_CLASS}
      >
        <TabsTrigger value={SHARED_TAB} className={PROVIDER_TAB_CLASS}>
          <Layers className="size-3.5" aria-hidden="true" />
          {t("All channels")}
        </TabsTrigger>
        {groups.map(([provider, drafts]) => (
          <TabsTrigger key={provider} value={provider} className={PROVIDER_TAB_CLASS}>
            <PlatformIcon provider={provider} className="size-3.5" />
            {platformDisplayName(provider)}
            {drafts.length > 1 ? (
              <span className="rounded-chip bg-hover-2 px-1.5 text-(length:--font-size-micro) text-ink-3">
                {drafts.length}
              </span>
            ) : (
              <span className="sr-only">{platformAccountName(drafts[0].channel)}</span>
            )}
            {drafts.some(needsAttention) && <AttentionDot />}
          </TabsTrigger>
        ))}
      </TabsList>
    </div>
  );
}

export function ChannelTabs({
  state,
  channels,
  active,
  onSelect,
}: {
  state: ComposerState;
  channels: ChannelDraftModel;
  active: string;
  onSelect: (tab: string) => void;
}) {
  const { t } = useI18n();
  const [recent, setRecent] = useState<Readonly<Record<string, string>>>({});
  const groups = draftsByProvider(channels.drafts);
  const needsAttention = (draft: ChannelDraft) =>
    providerErrors([draft], state.content.tiktokRequirements, t).length > 0;
  const channelFor = (provider: string, drafts: readonly ChannelDraft[]) => {
    const has = (id: string | undefined) => drafts.some((draft) => draft.channel.id === id);
    if (has(active)) return active;
    const last = recent[provider];
    return last !== undefined && has(last) ? last : drafts[0].channel.id;
  };
  const activeProvider =
    groups.find(([, drafts]) => drafts.some((draft) => draft.channel.id === active))?.[0] ??
    SHARED_TAB;
  return (
    <Tabs
      value={activeProvider}
      onValueChange={(provider) => {
        const group = groups.find(([key]) => key === provider);
        onSelect(group ? channelFor(provider, group[1]) : SHARED_TAB);
      }}
      className="flex min-w-0 flex-col @4xl:min-h-0 @4xl:flex-1"
    >
      {groups.length > 0 && <ProviderTabsList groups={groups} needsAttention={needsAttention} />}
      <div
        role="region"
        aria-label={t("Post content")}
        tabIndex={0}
        className={cn(
          "hide-scrollbar relative flex min-w-0 flex-col outline-none focus-visible:ring-2 focus-visible:ring-ring @4xl:min-h-0 @4xl:flex-1 @4xl:overflow-y-auto @4xl:overscroll-contain",
          groups.length === 0 && "pt-3 sm:pt-4",
        )}
      >
        <TabsContent value={SHARED_TAB} keepMounted className="mt-0 flex min-w-0 flex-col gap-3">
          <SharedContentSection state={state} channels={channels} />
        </TabsContent>
        {groups.map(([provider, drafts]) => (
          <TabsContent key={provider} value={provider} keepMounted className="mt-0 min-w-0">
            <ProviderChannels
              drafts={drafts}
              state={state}
              channels={channels}
              active={channelFor(provider, drafts)}
              onSelect={(channelId) => {
                setRecent((previous) => ({ ...previous, [provider]: channelId }));
                onSelect(channelId);
              }}
              needsAttention={needsAttention}
            />
          </TabsContent>
        ))}
      </div>
    </Tabs>
  );
}
