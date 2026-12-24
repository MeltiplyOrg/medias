import { lazy, Suspense, useState } from "react";
import { DynamicIslandSwap } from "@medias/ui/dynamic-island";
import { MeasuredSkeleton } from "@medias/ui/measured-skeleton";
import { MorphHeight } from "@medias/ui/morph-height";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@medias/ui/tabs";
import { cn } from "@medias/ui/utils";
import { PlatformIcon } from "@/components/primitives/platform-icon";
import { useI18n } from "@/lib/i18n";
import { platformAccountName } from "@/lib/platform-accounts";
import { platformDisplayName } from "@/lib/platforms";
import { resolvePublicationStatus } from "@/lib/publication-status";
import { PostAnalyticsSectionSample } from "./post-analytics-sample";
import { ChannelActions } from "./post-channel-actions";
import { ChannelNotes } from "./post-channel-notes";
import { PostJourneyCard } from "./post-journey-card";
import { PostStage } from "./post-stage";
import { resolvePostAnalytics } from "./posts-helpers";
import { PUBLICATION_ICON_TONE, publicationStatusPresentation } from "./status-presentation";
import type { PostDetailItem, PostRow } from "./types";

const PostAnalyticsSection = lazy(() =>
  import("./post-analytics-section").then((module) => ({ default: module.PostAnalyticsSection })),
);

export interface PostDetailBodyProps {
  post: PostRow;
  canMutate: boolean;
  onCancelChannel: (distributionIds: string[]) => void;
}

function useChannelName() {
  const { t } = useI18n();
  return (item: PostDetailItem) =>
    item.integration
      ? platformAccountName(item.integration)
      : item.distribution
        ? platformDisplayName(item.distribution.platform)
        : t("Unassigned channel");
}

function ChannelTabs({ channels }: { channels: PostDetailItem[] }) {
  const { t, tStatus } = useI18n();
  const channelName = useChannelName();
  return (
    <div className="shrink-0 overflow-x-auto">
      <TabsList aria-label={t("Channels")}>
        {channels.map((item) => {
          const status = resolvePublicationStatus(item.status);
          const tone = publicationStatusPresentation(status).tone;
          const provider = item.integration?.platform ?? item.distribution?.platform ?? "";
          return (
            <TabsTrigger key={item.id} value={item.id} className="gap-1.5">
              <PlatformIcon provider={provider} className="size-3.5" />
              {channelName(item)}
              <span
                aria-hidden="true"
                className={cn("size-1.5 rounded-full bg-current", PUBLICATION_ICON_TONE[tone])}
              />
              <span className="sr-only">{tStatus(status)}</span>
            </TabsTrigger>
          );
        })}
      </TabsList>
    </div>
  );
}

function ChannelPanel({
  post,
  item,
  canMutate,
  onCancelChannel,
}: PostDetailBodyProps & { item: PostDetailItem }) {
  const channelName = useChannelName()(item);
  return (
    <article aria-label={channelName} className="flex flex-col gap-3">
      <PostJourneyCard post={post} item={item}>
        <ChannelNotes item={item} />
        {item.distribution && (
          <ChannelActions
            distribution={item.distribution}
            status={item.status}
            channelName={channelName}
            canMutate={canMutate}
            queueOwned={Boolean(post.post?.queue_membership)}
            onCancel={() => onCancelChannel(item.distribution ? [item.distribution.id] : [])}
          />
        )}
      </PostJourneyCard>
      <PostStage post={post} item={item} />
    </article>
  );
}

function needsAttention(item: PostDetailItem): boolean {
  return item.status === "failed" || item.status === "needs_reconciliation";
}

function Channels(props: PostDetailBodyProps) {
  const { channels } = props.post;
  const [picked, setPicked] = useState<string | null>(null);
  const [direction, setDirection] = useState<1 | -1>(1);
  const active =
    channels.find((item) => item.id === picked) ?? channels.find(needsAttention) ?? channels[0];
  if (!active) {
    return (
      <>
        <PostJourneyCard post={props.post} />
        <PostStage post={props.post} />
      </>
    );
  }
  const select = (id: string) => {
    const index = (value: string) => channels.findIndex((item) => item.id === value);
    setDirection(index(id) > index(active.id) ? 1 : -1);
    setPicked(id);
  };
  return (
    <Tabs value={active.id} onValueChange={select} className="flex flex-col gap-3">
      <ChannelTabs channels={channels} />
      <MorphHeight className="shrink-0">
        <DynamicIslandSwap id={active.id} direction={direction}>
          <TabsContent value={active.id} className="mt-0">
            <ChannelPanel {...props} item={active} />
          </TabsContent>
        </DynamicIslandSwap>
      </MorphHeight>
    </Tabs>
  );
}

export function PostDetailBody(props: PostDetailBodyProps) {
  const { t } = useI18n();
  const analytics = resolvePostAnalytics(props.post);
  return (
    <div className="flex flex-col gap-3">
      <Channels {...props} />
      {analytics.visible && (
        <Suspense
          fallback={
            <MeasuredSkeleton
              label={t("Loading…")}
              sample={
                <PostAnalyticsSectionSample
                  awaiting={analytics.awaiting}
                  metricIds={analytics.metrics.map((metric) => metric.id)}
                  untrackedIds={analytics.untracked}
                />
              }
            />
          }
        >
          <PostAnalyticsSection analytics={analytics} />
        </Suspense>
      )}
    </div>
  );
}
