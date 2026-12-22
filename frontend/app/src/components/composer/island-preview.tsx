import { useContext, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Eye, X } from "lucide-react";
import { Button } from "@medias/ui/button";
import { DynamicIslandSwap } from "@medias/ui/dynamic-island";
import { cn } from "@medias/ui/utils";
import { DrawerSectionActiveContext, IslandContext } from "@/components/layout/island-context";
import { PlatformIcon } from "@/components/primitives/platform-icon";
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
}

export function IslandPreview({
  drafts,
  sharedContent,
  attachments,
  channelId,
  onChannelChange,
}: IslandPreviewProps) {
  const { t } = useI18n();
  const island = useContext(IslandContext);
  const active = useContext(DrawerSectionActiveContext);
  const claim = island?.claim;
  const [expanded, setExpanded] = useState(false);
  const [direction, setDirection] = useState<1 | -1>(1);

  useLayoutEffect(() => {
    if (active) return claim?.("preview");
  }, [active, claim]);

  const slot = island?.slots.preview;
  if (!active || !island || !slot) return null;

  const compact = island.previewSize === "compact";
  if (compact && !expanded) {
    return createPortal(
      <div className="p-1">
        <Button
          variant="ghost"
          className="h-8 w-26 rounded-full text-xs font-semibold text-island-ink hover:bg-island-ink/14 hover:text-island-ink"
          onClick={() => setExpanded(true)}
        >
          <Eye className="size-3.5" aria-hidden="true" />
          {t("Preview")}
        </Button>
      </div>,
      slot,
    );
  }

  const draft = drafts.find((candidate) => candidate.channel.id === channelId) ?? drafts[0];
  const groups = draftsByProvider(drafts);
  const activeProvider = draft?.channel.platform.toLowerCase();
  const siblings = groups.find(([provider]) => provider === activeProvider)?.[1] ?? [];
  const show = (next: ChannelDraft) => {
    setDirection(draft && drafts.indexOf(next) < drafts.indexOf(draft) ? -1 : 1);
    onChannelChange?.(next.channel.id);
  };
  return createPortal(
    <section
      aria-label={t("Post preview")}
      className={cn("p-2", island.previewSize === "medium" ? "w-56" : "w-80 max-w-full")}
    >
      <div className="flex items-center gap-1 pb-2">
        <div className="flex min-w-0 flex-1 gap-0.5 overflow-x-auto">
          {groups.map(([provider, group]) => {
            const current = provider === activeProvider;
            const label =
              group.length > 1
                ? platformDisplayName(provider)
                : `${platformDisplayName(provider)} · ${platformAccountName(group[0].channel)}`;
            return (
              <Button
                key={provider}
                variant="ghost"
                size="icon"
                className={cn(
                  "size-7 shrink-0 rounded-full text-island-ink hover:bg-island-ink/14 hover:text-island-ink",
                  current && "bg-island-ink hover:bg-island-ink",
                )}
                aria-label={label}
                aria-pressed={current}
                title={label}
                onClick={() => show(current && draft ? draft : group[0])}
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
            <span className="px-1 text-xs font-semibold leading-7 text-island-ink">
              {t("Preview")}
            </span>
          )}
        </div>
        {compact && (
          <Button
            variant="ghost"
            size="icon"
            className="size-7 shrink-0 rounded-full text-island-ink hover:bg-island-ink/14 hover:text-island-ink"
            aria-label={t("Close")}
            onClick={() => setExpanded(false)}
          >
            <X className="size-3.5" aria-hidden="true" />
          </Button>
        )}
      </div>
      {siblings.length > 1 && (
        <div className="flex gap-1 overflow-x-auto pb-2">
          {siblings.map((candidate) => (
            <Button
              key={candidate.channel.id}
              variant="ghost"
              size="sm"
              className={cn(
                "h-6 shrink-0 rounded-full px-2.5 text-xs text-island-ink/70 hover:bg-island-ink/14 hover:text-island-ink",
                candidate === draft && "bg-island-ink/14 text-island-ink",
              )}
              aria-pressed={candidate === draft}
              onClick={() => show(candidate)}
            >
              <span className="max-w-32 truncate">{platformAccountName(candidate.channel)}</span>
            </Button>
          ))}
        </div>
      )}
      <DynamicIslandSwap
        id={draft?.channel.id ?? "none"}
        direction={direction}
        className="rounded-screen"
      >
        <PostMockup
          platform={draft?.channel.platform.toLowerCase() ?? ""}
          author={draft ? platformAccountName(draft.channel) : t("Your channel")}
          picture={draft?.channel.avatar_url}
          title={typeof draft?.settings.title === "string" ? draft.settings.title : undefined}
          caption={
            draft ? captionWithSignature(draft.content, draft.signature) : sharedContent.trim()
          }
          attachments={draft ? draft.attachments : attachments}
        />
      </DynamicIslandSwap>
      {!draft && (
        <p className="px-1 pt-2 text-(length:--font-size-micro) text-island-ink/60">
          {t("Select a channel to see its layout.")}
        </p>
      )}
    </section>,
    slot,
  );
}
