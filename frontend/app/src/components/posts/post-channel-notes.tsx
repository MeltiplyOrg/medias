import { TriangleAlert } from "lucide-react";
import { Input } from "@medias/ui/input";
import { useI18n } from "@/lib/i18n";
import { useWorkspace } from "@/context/workspace.context";
import { BroadcastControls } from "./broadcast-controls";
import type { Distribution } from "@/types";
import type { PostDetailItem } from "./types";

function DeliveryNotes({ distribution }: { distribution: Distribution }) {
  const { t } = useI18n();
  const { canWriteContent } = useWorkspace();
  const delivered = distribution.status === "delivered";
  return (
    <>
      {delivered && (
        <p className="text-xs text-ink-3">
          {t(
            "Delivered to the provider; not a published Post. Finish the native draft, inbox handoff, experiment, or broadcast on its provider.",
          )}
        </p>
      )}
      {canWriteContent && distribution.provider_reference?.startsWith("live:") && (
        <BroadcastControls key={distribution.id} distributionId={distribution.id} />
      )}
      {delivered && distribution.provider_reference && (
        <label className="flex min-w-0 flex-col gap-1 text-left text-xs text-ink-3">
          {t("Provider reference (not a published Post ID)")}
          <Input readOnly value={distribution.provider_reference} />
        </label>
      )}
      {distribution.provider_warnings?.includes("instagram_crossshare_failed") && (
        <p role="status" className="text-xs text-red">
          {t(
            "The Threads Post published, but sharing it to Instagram Stories failed. Do not retry the Threads publication.",
          )}
        </p>
      )}
      {distribution.provider_warnings?.includes("instagram_publish_partial") && (
        <p role="status" className="text-xs text-red">
          {t(
            "Instagram published this Post, but some requested content was not attached. Check it on Instagram; do not publish it again.",
          )}
        </p>
      )}
    </>
  );
}

function useFailureText(item: PostDetailItem): string | null | undefined {
  const { t } = useI18n();
  return item.distribution?.failure?.code ===
    "tiktok_unaudited_client_can_only_post_to_private_accounts"
    ? t(
        "TikTok has not audited this app yet. Direct Post works only if the TikTok account is private and Privacy Level is “Private (Self Only)”. Change both and create a new post, or use Send to TikTok inbox.",
      )
    : item.errorMessage;
}

export function ChannelNotes({ item }: { item: PostDetailItem }) {
  const { t } = useI18n();
  const distribution = item.distribution;
  const failureText = useFailureText(item);
  const hasCaptionOverride =
    !distribution?.publication &&
    Boolean(item.target?.title_override ?? item.target?.description_override ?? null);

  return (
    <div className="flex flex-col gap-2 px-2 text-center empty:hidden">
      {!distribution && !item.calendarEvent && (
        <p className="text-(length:--font-size-micro) text-ink-2">
          {t(
            "Saved destination — not scheduled yet. Scheduling or removing this Channel leaves every other Channel's result unchanged.",
          )}
        </p>
      )}
      {hasCaptionOverride && (
        <p className="text-(length:--font-size-micro) text-ink-2">
          {t("This Channel publishes its own caption for the post.")}
        </p>
      )}
      {item.status === "needs_reconciliation" && (
        <p className="flex items-start justify-center gap-1.5 text-(length:--font-size-micro) text-orange">
          <TriangleAlert className="size-3.5 shrink-0 mt-px" />
          {t(
            "This post's state could not be confirmed with the platform. It may need manual review.",
          )}
        </p>
      )}
      {failureText && (
        <p className="rounded-control border border-red/20 bg-red-tint px-2 py-1.5 text-(length:--font-size-micro) text-red">
          {failureText}
        </p>
      )}
      {distribution && <DeliveryNotes distribution={distribution} />}
    </div>
  );
}
