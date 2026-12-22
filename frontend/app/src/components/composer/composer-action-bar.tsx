import { useContext } from "react";
import { createPortal } from "react-dom";
import { Loader2 } from "lucide-react";
import { domAnimation, LazyMotion, m } from "motion/react";
import { Button } from "@medias/ui/button";
import { useReducedMotionPreference } from "@medias/ui/use-reduced-motion";
import { useI18n } from "@/lib/i18n";
import { ComposerHeaderContext } from "./composer-header-context";
import { publishModeAction, type PublishMode } from "./composer-content";
import { PUBLISH_MODE_ICONS } from "./publishing-section";
import type { Translate } from "./provider-descriptor";

function submitLabel(
  mode: PublishMode,
  postId: string | null,
  profileCount: number,
  t: Translate,
): string {
  if (profileCount <= 1) return publishModeAction(mode, postId, t);
  if (mode === "draft") return t("Save Drafts");
  return mode === "schedule" ? t("Schedule Posts") : t("Publish Posts");
}

export function ComposerActionBar({
  savedAt,
  isDirty,
  functionalConsent,
  publishMode,
  postId,
  profileCount,
  disabled,
  isSubmitting,
  providerError,
  onSubmit,
}: {
  savedAt: string | null;
  isDirty: boolean;
  functionalConsent: boolean;
  publishMode: PublishMode;
  postId: string | null;
  profileCount: number;
  disabled: boolean;
  isSubmitting: boolean;
  providerError: string | undefined;
  onSubmit: () => void;
}) {
  const { t, language } = useI18n();
  const header = useContext(ComposerHeaderContext);
  const reducedMotion = useReducedMotionPreference();
  const PublishModeIcon = PUBLISH_MODE_ICONS[publishMode];
  let message = "";
  if (savedAt && !isDirty) {
    message = t("Saved to your workspace at {time}", {
      time: new Date(savedAt).toLocaleTimeString(language),
    });
  } else if (isDirty) {
    message = functionalConsent
      ? t("Unsaved changes are kept in this browser until you save.")
      : t("Unsaved changes are not kept in this browser; interrupted uploads must be restarted.");
  }
  const status = (
    <LazyMotion features={domAnimation}>
      <m.div
        initial={false}
        animate={{ height: message ? "auto" : 0 }}
        transition={
          reducedMotion ? { duration: 0 } : { type: "spring", duration: 0.4, bounce: 0.2 }
        }
        className="overflow-hidden"
      >
        <p className="text-(length:--font-size-micro) leading-snug text-ink-3" role="status">
          {message}
        </p>
      </m.div>
    </LazyMotion>
  );
  const submit = (
    <Button
      type="button"
      variant="default"
      size="sm"
      onClick={onSubmit}
      disabled={disabled}
      className="h-8 shrink-0 gap-1.5"
      title={
        publishMode === "draft"
          ? t("Saves this post's text, attachments, and channel settings without publishing")
          : providerError
      }
    >
      {isSubmitting ? (
        <Loader2 className="size-3.5 animate-spin" />
      ) : (
        <PublishModeIcon className="size-3.5" />
      )}
      {submitLabel(publishMode, postId, profileCount, t)}
    </Button>
  );
  if (!header) {
    return (
      <>
        {status}
        {submit}
      </>
    );
  }
  return (
    <>
      {header.status && createPortal(status, header.status)}
      {header.action && createPortal(submit, header.action)}
    </>
  );
}
