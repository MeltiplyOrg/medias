import { PostMockup, type MockupMedia } from "@/components/composer/post-mockup";
import { usePublishingTimeZone } from "@/context/publishing-timezone.context";
import { useI18n } from "@/lib/i18n";
import { platformAccountName } from "@/lib/platform-accounts";
import { platformDisplayName } from "@/lib/platforms";
import { resolveStageTime } from "./post-journey";
import { formatPostDate, resolveChannelMedia, resolveRowCaption } from "./posts-helpers";
import type { ChannelMediaItem, PostDetailItem, PostRow } from "./types";

function toMockupMedia(media: ChannelMediaItem): MockupMedia {
  const asset = media.attachment?.asset;
  return {
    key: media.assetId,
    assetId: media.assetId,
    assetType: media.assetType,
    mimeType: media.contentType ?? asset?.mime_type ?? null,
    name: asset?.title ?? "",
    previewUrl: "",
    assetStatus: asset?.status ?? "ready",
  };
}

function channelIdentity(item: PostDetailItem | undefined) {
  const account = item?.integration;
  const platform = account?.platform ?? item?.distribution?.platform;
  return {
    platform: platform?.toLowerCase() ?? "plain",
    author: account ? platformAccountName(account) : platform ? platformDisplayName(platform) : "",
    picture: account?.avatar_url,
  };
}

export function PostStage({ post, item }: { post: PostRow; item?: PostDetailItem }) {
  const { t, language } = useI18n();
  const timeZone = usePublishingTimeZone();
  const when = formatPostDate(resolveStageTime("published", post, item), timeZone, language);
  const media =
    item?.attachments ?? (post.post ? resolveChannelMedia(post.post, undefined, undefined) : []);
  return (
    <div className="flex justify-center rounded-card bg-inset p-4">
      <div className="w-full max-w-80 rounded-screen shadow-hairline">
        <PostMockup
          full
          when={when ?? ""}
          placeholder={t("No caption")}
          {...channelIdentity(item)}
          title={item?.distribution?.title_override ?? post.post?.title ?? undefined}
          caption={item?.caption || resolveRowCaption(post)}
          attachments={media.map(toMockupMedia)}
        />
      </div>
    </div>
  );
}
