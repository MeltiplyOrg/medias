import type React from "react";
import { useContext, useLayoutEffect, useState } from "react";
import { Schema } from "effect";
import { Eye, X } from "lucide-react";
import { Button } from "@medias/ui/button";
import { DynamicIslandSwap } from "@medias/ui/dynamic-island";
import { cn } from "@medias/ui/utils";
import { DrawerSectionActiveContext, IslandContext } from "@/components/layout/island-context";
import { PlatformIcon } from "@/components/primitives/platform-icon";
import { IslandPortal } from "@/components/layout/island-portal";
import { useI18n } from "@/lib/i18n";
import { platformAccountName } from "@/lib/platform-accounts";
import { platformDisplayName } from "@/lib/platforms";
import { captionWithSignature } from "@/lib/publishing-preferences";
import type { AttachmentEntry } from "./attachment-state";
import { draftsByProvider, type ChannelDraft } from "./channel-drafts";
import { PostMockup } from "./post-mockup";

interface IslandPreviewProps {
  drafts: readonly ChannelDraft[];
  sharedContent: string;
  attachments: readonly AttachmentEntry[];
  channelId?: string;
  onChannelChange?: (channelId: string) => void;
  action?: React.ReactNode;
}

export function IslandPreview(props: IslandPreviewProps) {
  const { t } = useI18n();
  const island = useContext(IslandContext);
  const active = useContext(DrawerSectionActiveContext);
  const claim = island?.claim;
  const [expanded, setExpanded] = useState(false);

  useLayoutEffect(() => {
    if (active) return claim?.("preview");
  }, [active, claim]);

  const slot = island?.slots.preview ?? null;
  if (!active || !island) return null;

  const compact = island.previewSize === "compact";
  if (compact && !expanded) {
    return (
      <IslandPortal slot={slot}>
        <div className="flex items-center gap-1 p-1">
          <Button
            variant="island"
            size={props.action ? "icon" : "default"}
            className={cn("text-xs font-semibold", !props.action && "h-8 w-26")}
            aria-label={t("Preview")}
            onClick={() => setExpanded(true)}
          >
            <Eye className="size-3.5" aria-hidden="true" />
            {!props.action && t("Preview")}
          </Button>
          {props.action}
        </div>
      </IslandPortal>
    );
  }

  return (
    <IslandPortal slot={slot}>
      <section
        aria-label={t("Post preview")}
        className={cn("p-2", island.previewSize === "medium" ? "w-56" : "w-80 max-w-full")}
      >
        <PreviewPanel {...props} onClose={compact ? () => setExpanded(false) : undefined} />
      </section>
    </IslandPortal>
  );
}

function PreviewPanel({
  drafts,
  sharedContent,
  attachments,
  channelId,
  onChannelChange,
  onClose,
}: IslandPreviewProps & { onClose?: () => void }) {
  const { t } = useI18n();
  const [direction, setDirection] = useState<1 | -1>(1);
  const draft = drafts.find((candidate) => candidate.channel.id === channelId) ?? drafts[0];
  const show = (next: ChannelDraft) => {
    setDirection(draft && drafts.indexOf(next) < drafts.indexOf(draft) ? -1 : 1);
    onChannelChange?.(next.channel.id);
  };
  return (
    <>
      <div className="flex items-center gap-1 pb-2">
        <ProviderSwitcher drafts={drafts} draft={draft} onShow={show} />
        {onClose && (
          <Button
            variant="island"
            size="icon"
            className="size-7 shrink-0"
            aria-label={t("Close")}
            onClick={onClose}
          >
            <X className="size-3.5" aria-hidden="true" />
          </Button>
        )}
      </div>
      <SiblingSwitcher drafts={drafts} draft={draft} onShow={show} />
      <DynamicIslandSwap
        id={draft?.channel.id ?? "none"}
        direction={direction}
        className="rounded-screen"
      >
        <DraftMockup draft={draft} sharedContent={sharedContent} attachments={attachments} />
      </DynamicIslandSwap>
      {!draft && (
        <p className="px-1 pt-2 text-(length:--font-size-micro) text-island-ink/60">
          {t("No channel selected")}
        </p>
      )}
    </>
  );
}

interface SwitcherProps {
  drafts: readonly ChannelDraft[];
  draft: ChannelDraft | undefined;
  onShow: (draft: ChannelDraft) => void;
}

function ProviderSwitcher({ drafts, draft, onShow }: SwitcherProps) {
  const { t } = useI18n();
  const activeProvider = draft?.channel.platform.toLowerCase();
  return (
    <div className="flex min-w-0 flex-1 gap-0.5 overflow-x-auto">
      {draftsByProvider(drafts).map(([provider, group]) => {
        const current = provider === activeProvider;
        const label =
          group.length > 1
            ? platformDisplayName(provider)
            : `${platformDisplayName(provider)} · ${platformAccountName(group[0].channel)}`;
        return (
          <Button
            key={provider}
            variant={current ? "island-solid" : "island"}
            size="icon"
            className="size-7 shrink-0"
            aria-label={label}
            aria-pressed={current}
            title={label}
            onClick={() => onShow(current && draft ? draft : group[0])}
          >
            <PlatformIcon
              provider={provider}
              surface={current ? "light" : "dark"}
              className="size-4"
            />
          </Button>
        );
      })}
      {!draft && (
        <span className="px-1 text-xs font-semibold leading-7 text-island-ink">{t("Preview")}</span>
      )}
    </div>
  );
}

function SiblingSwitcher({ drafts, draft, onShow }: SwitcherProps) {
  const activeProvider = draft?.channel.platform.toLowerCase();
  const siblings =
    draftsByProvider(drafts).find(([provider]) => provider === activeProvider)?.[1] ?? [];
  if (siblings.length < 2) return null;
  return (
    <div className="flex gap-1 overflow-x-auto pb-2">
      {siblings.map((candidate) => (
        <Button
          key={candidate.channel.id}
          variant={candidate === draft ? "island-tint" : "island"}
          size="sm"
          className={cn("h-6 shrink-0 px-2.5 text-xs", candidate !== draft && "text-island-ink/70")}
          aria-pressed={candidate === draft}
          onClick={() => onShow(candidate)}
        >
          <span className="max-w-32 truncate">{platformAccountName(candidate.channel)}</span>
        </Button>
      ))}
    </div>
  );
}

function DraftMockup({
  draft,
  sharedContent,
  attachments,
}: {
  draft: ChannelDraft | undefined;
  sharedContent: string;
  attachments: readonly AttachmentEntry[];
}) {
  const { t } = useI18n();
  if (!draft) {
    return (
      <PostMockup
        platform=""
        author={t("Your channel")}
        caption={sharedContent.trim()}
        attachments={attachments}
      />
    );
  }
  const title = draft.settings.title;
  return (
    <PostMockup
      platform={draft.channel.platform.toLowerCase()}
      author={platformAccountName(draft.channel)}
      picture={draft.channel.avatar_url}
      title={Schema.is(Schema.String)(title) ? title : undefined}
      caption={captionWithSignature(draft.content, draft.signature)}
      attachments={draft.attachments}
    />
  );
}
