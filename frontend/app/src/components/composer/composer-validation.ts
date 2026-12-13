import { codePointLength } from "@meltiply/domain";
import { platformAccountName } from "@/lib/platform-accounts";
import { captionWithSignature } from "@/lib/publishing-preferences";
import type { PlatformCapability } from "@/types";
import { attachmentPhase, needsFileReselection, type AttachmentEntry } from "./attachment-state";
import { contentRulesFor, type ChannelDraft } from "./channel-drafts";
import type { PublishMode } from "./composer-content";
import type { ContentRules, Translate } from "./provider-descriptor";

export interface SubmissionInput {
  type: PublishMode;
  drafts: readonly ChannelDraft[];
  attachments: readonly AttachmentEntry[];
  selectedProfileIds: readonly string[];
  ownerProfileId: string | null;
  profileNames: ReadonlyMap<string, string>;
  sharedContent: string;
  scheduleIsValid: boolean;
  scheduleIsPast: boolean;
  queueError: string | null;
  capabilitiesPending: boolean;
  providerErrors: readonly string[];
  t: Translate;
}

function destinationErrors(input: SubmissionInput): string[] {
  const { type, drafts, selectedProfileIds, ownerProfileId, profileNames, t } = input;
  const errors: string[] = [];
  if (selectedProfileIds.length === 0 || ownerProfileId === null) {
    errors.push(t("Select a Brand Profile before publishing."));
  }
  if (type === "draft") return errors;
  if (drafts.length === 0) {
    errors.push(t("Please select at least one destination channel."));
  }
  const targetedProfiles = new Set(drafts.map((draft) => draft.channel.brand_profile_id));
  for (const profileId of selectedProfileIds) {
    if (!targetedProfiles.has(profileId)) {
      errors.push(
        t("{name}: select at least one destination channel.", {
          name: profileNames.get(profileId) ?? t("Unknown profile"),
        }),
      );
    }
  }
  return errors;
}

function compositionErrors(input: SubmissionInput): string[] {
  const { type, drafts, attachments, sharedContent, t } = input;
  const errors: string[] = [];
  const reselect = attachments.filter(needsFileReselection);
  const starting = attachments.filter(
    (attachment) =>
      attachment.assetId === null &&
      !needsFileReselection(attachment) &&
      attachment.uploadStatus !== "failed" &&
      attachment.uploadStatus !== "cancelled",
  );
  const terminalFailures = attachments.filter((attachment) => {
    if (needsFileReselection(attachment)) return false;
    return attachmentPhase(attachment, t).failed;
  });
  if (reselect.length > 0) {
    errors.push(t("Select the same local file again to resume this upload, or remove it."));
  }
  if (
    !sharedContent.trim() &&
    attachments.length === 0 &&
    !drafts.some((draft) => contentRulesFor(draft).hostsContent) &&
    !drafts.some((draft) => draft.content.trim())
  ) {
    errors.push(t("Post must contain text content or at least one media item."));
  }
  if (starting.length > 0) {
    errors.push(
      t("Wait for {count} attachment(s) to finish starting their upload, or remove them.", {
        count: starting.length,
      }),
    );
  }
  for (const attachment of terminalFailures) {
    errors.push(
      type === "draft"
        ? t("Attachment {file} failed. Retry or replace it, or remove it before saving.", {
            file: attachment.name,
          })
        : t("Attachment {file} failed. Retry or replace it, or remove it before submitting.", {
            file: attachment.name,
          }),
    );
  }
  if (codePointLength(sharedContent) > 10_000) {
    errors.push(t("Post text exceeds the 10000-character limit."));
  }
  if (type === "schedule" && !input.scheduleIsValid) {
    errors.push(t("Please provide a valid schedule date and time."));
  } else if (type === "schedule" && input.scheduleIsPast) {
    errors.push(t("Choose a future date and time to schedule this post."));
  }
  if (type === "queue" && input.queueError !== null) {
    errors.push(input.queueError);
  }
  return errors;
}

export function queueValidationError({
  copyCount,
  ownerProfileId,
  profileNames,
  queueSelected,
  selectedProfileIds,
  t,
}: {
  copyCount: number;
  ownerProfileId: string | null;
  profileNames: ReadonlyMap<string, string>;
  queueSelected: boolean;
  selectedProfileIds: readonly string[];
  t: Translate;
}): string | null {
  if (!queueSelected) return t("Choose a Queue before submitting.");
  if (selectedProfileIds.length !== 1) {
    return t("Choose exactly one destination Brand Profile before adding this post to a Queue.");
  }
  const destinationProfileId = selectedProfileIds[0];
  if (ownerProfileId !== null && destinationProfileId !== ownerProfileId) {
    const owner = profileNames.get(ownerProfileId) ?? t("Unknown profile");
    const destination = profileNames.get(destinationProfileId) ?? t("Unknown profile");
    return t(
      "Post owner {owner} does not match Queue/destination profile {destination}. Select {owner} as the only destination profile, or compose the post from {destination}.",
      { destination, owner },
    );
  }
  if (copyCount > 0) {
    return t(
      "This post has copies in other Brand Profiles. Add the owning profile's post to its Queue instead.",
    );
  }
  return null;
}

function captionErrors(draft: ChannelDraft, rules: ContentRules, t: Translate): string[] {
  const name = platformAccountName(draft.channel);
  const errors: string[] = [];
  const finalCaption = captionWithSignature(draft.content, draft.signature);
  if (!draft.content.trim() && draft.attachments.length === 0 && !rules.hostsContent) {
    errors.push(t("{name}: post text is empty for this channel.", { name }));
  }
  if (rules.captionless && (finalCaption.trim() || draft.signature)) {
    errors.push(
      t(
        "{name}: Stories do not accept a caption or signature. Clear this Channel's custom text and turn off its signature.",
        { name },
      ),
    );
  }
  const maxCaption = rules.captionLimit ?? draft.capability?.max_caption_length;
  if (
    maxCaption !== null &&
    maxCaption !== undefined &&
    codePointLength(finalCaption) > maxCaption
  ) {
    errors.push(
      t("{name}: text exceeds the {limit}-character limit for this platform.", {
        name,
        limit: maxCaption,
      }),
    );
  }
  return errors;
}

function mediaCountErrors(draft: ChannelDraft, rules: ContentRules, t: Translate): string[] {
  const { capability, attachments } = draft;
  const name = platformAccountName(draft.channel);
  const errors: string[] = [];
  if (
    !rules.mediaOptional &&
    capability?.min_media_count != null &&
    capability.min_media_count > 0 &&
    attachments.length < capability.min_media_count
  ) {
    errors.push(
      t("{name}: requires at least {limit} attachment(s) per post.", {
        name,
        limit: capability.min_media_count,
      }),
    );
  }
  if (capability?.max_media_count != null && attachments.length > capability.max_media_count) {
    errors.push(
      t("{name}: accepts at most {limit} attachment(s) per post.", {
        name,
        limit: capability.max_media_count,
      }),
    );
  }
  return errors;
}

function combinationErrors(
  draft: ChannelDraft,
  capability: PlatformCapability,
  t: Translate,
): string[] {
  if (draft.attachments.length <= 1) return [];
  const name = platformAccountName(draft.channel);
  const combined = capability.multi_asset_types ?? [];
  if (combined.length === 0) {
    return [t("{name}: cannot publish more than one attachment per post.", { name })];
  }
  const accepted = new Set(combined);
  const unsupported = draft.attachments.some(
    (attachment) => attachment.assetType && !accepted.has(attachment.assetType),
  );
  return unsupported
    ? [
        t(
          "{name}: cannot combine these attachments; a multi-attachment post accepts {types} media only.",
          { name, types: combined.join(" or ") },
        ),
      ]
    : [];
}

function attachmentErrors(draft: ChannelDraft, t: Translate): string[] {
  const { capability } = draft;
  const name = platformAccountName(draft.channel);
  const errors: string[] = [];
  const acceptedAssetTypes = new Set(capability?.asset_types ?? []);
  for (const attachment of draft.attachments) {
    const assetType = attachment.assetType;
    if (assetType && capability && acceptedAssetTypes.size === 0) {
      errors.push(t("{name}: this channel does not accept media attachments.", { name }));
    } else if (assetType && capability && !acceptedAssetTypes.has(assetType)) {
      errors.push(
        t("{name}: this channel does not accept {type} media.", { name, type: assetType }),
      );
    }
    const phase = attachmentPhase(attachment, t);
    if (!phase.failed && !phase.ready) {
      errors.push(
        t("{name}: wait for attachment {file} to finish processing before publishing.", {
          name,
          file: attachment.name,
        }),
      );
    }
  }
  return errors;
}

function channelErrors(draft: ChannelDraft, t: Translate): string[] {
  const rules = contentRulesFor(draft);
  const name = platformAccountName(draft.channel);
  return [
    ...(draft.capability?.publish === false
      ? [t("{name}: publishing is not available for this channel.", { name })]
      : []),
    ...captionErrors(draft, rules, t),
    ...mediaCountErrors(draft, rules, t),
    ...(draft.capability ? combinationErrors(draft, draft.capability, t) : []),
    ...attachmentErrors(draft, t),
  ];
}

export function validateSubmission(input: SubmissionInput): string[] {
  const errors = [...destinationErrors(input), ...compositionErrors(input)];
  if (input.type === "draft") return errors;
  if (input.capabilitiesPending) {
    errors.push(input.t("Platform publishing limits are still loading; try again in a moment."));
  }
  errors.push(...input.providerErrors);
  for (const draft of input.drafts) errors.push(...channelErrors(draft, input.t));
  return errors;
}
