import { useI18n } from "@/lib/i18n";
import { platformAccountName } from "@/lib/platform-accounts";
import { resolvePublicationStatus } from "@/lib/publication-status";
import type { Distribution } from "@/types";
import { attachmentKeysOf, mediaKindsOf } from "./attachment-state";
import { ChannelAttachments } from "./channel-attachments";
import { ChannelCaption } from "./channel-caption";
import type { ChannelDraft } from "./channel-drafts";
import { ComposerSection } from "./composer-section";
import { PlatformSettings, settingsForAttachmentOrder } from "./platform-settings";
import type { ChannelDraftModel } from "./use-channel-drafts";
import type { ComposerState } from "./use-composer-state";

export function ChannelSection({
  draft,
  distribution,
  state,
  onChange,
}: {
  draft: ChannelDraft;
  distribution: Distribution | undefined;
  state: ComposerState;
  onChange: ChannelDraftModel["changeOverride"];
}) {
  const { tStatus } = useI18n();
  const { channel } = draft;
  return (
    <section
      aria-label={platformAccountName(channel)}
      className="flex min-w-0 shrink-0 flex-col gap-3"
    >
      <ComposerSection provider={channel.platform} title={draft.label}>
        {distribution && (
          <p className="text-(length:--font-size-micro) text-ink-3">
            {tStatus(resolvePublicationStatus(distribution.status))}
          </p>
        )}
        <ChannelCaption
          draft={draft}
          sharedContent={state.content.sharedContent}
          hasSignatureTemplate={state.signatureTemplate !== undefined}
          onChange={(updates) => onChange(channel.id, updates)}
        />
      </ComposerSection>

      <ChannelAttachments draft={draft} attachments={state.attachments} />

      <PlatformSettings
        provider={channel.platform}
        channelName={platformAccountName(channel)}
        channelId={channel.id}
        capability={draft.capability}
        settings={settingsForAttachmentOrder(draft.settings, attachmentKeysOf(draft.attachments))}
        mediaKinds={mediaKindsOf(draft.attachments)}
        onChange={(settings) => onChange(channel.id, { settings })}
        onRequirementsChange={state.content.handleRequirementsChange}
      />
    </section>
  );
}
