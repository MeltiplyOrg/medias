import { Layers } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@medias/ui/tabs";
import { PlatformIcon } from "@/components/primitives/platform-icon";
import { useI18n } from "@/lib/i18n";
import { platformAccountName } from "@/lib/platform-accounts";
import { providerErrors } from "./channel-drafts";
import { ChannelSection } from "./channel-section";
import { SharedContentSection } from "./shared-content-section";
import type { ChannelDraftModel } from "./use-channel-drafts";
import type { ComposerState } from "./use-composer-state";

export const SHARED_TAB = "all";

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
  const { drafts } = channels;
  const distributions = state.identity.postQuery.data?.distributions ?? [];
  return (
    <Tabs value={active} onValueChange={onSelect} className="flex min-w-0 flex-col gap-3">
      {drafts.length > 0 && (
        <TabsList
          aria-label={t("Channels")}
          className="sticky top-0 z-20 w-full shrink-0 overflow-x-auto"
        >
          <TabsTrigger value={SHARED_TAB} className="h-8 shrink-0 gap-1.5">
            <Layers className="size-3.5" aria-hidden="true" />
            {t("All channels")}
          </TabsTrigger>
          {drafts.map((draft) => (
            <TabsTrigger
              key={draft.channel.id}
              value={draft.channel.id}
              className="h-8 shrink-0 gap-1.5"
              title={draft.label}
            >
              <PlatformIcon provider={draft.channel.platform} className="size-3.5" />
              <span className="max-w-32 truncate">{platformAccountName(draft.channel)}</span>
              {providerErrors([draft], state.content.tiktokRequirements, t).length > 0 && (
                <>
                  <span className="size-1.5 shrink-0 rounded-full bg-red" aria-hidden="true" />
                  <span className="sr-only">{t("Needs attention")}</span>
                </>
              )}
            </TabsTrigger>
          ))}
        </TabsList>
      )}
      <TabsContent value={SHARED_TAB} keepMounted className="mt-0 flex min-w-0 flex-col gap-3">
        <SharedContentSection state={state} channels={channels} />
      </TabsContent>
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
