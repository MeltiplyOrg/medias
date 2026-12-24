import type React from "react";
import { useContext, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Loader2 } from "lucide-react";
import { Button } from "@medias/ui/button";
import { morphHeightEffect } from "@medias/ui/effects";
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

function SavedStatus({
  savedAt,
  isDirty,
  functionalConsent,
}: {
  savedAt: string | null;
  isDirty: boolean;
  functionalConsent: boolean;
}) {
  const { t, language } = useI18n();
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
  const box = useRef<HTMLDivElement>(null);
  const height = useRef<number>(undefined);
  useLayoutEffect(() => {
    if (!box.current) return;
    morphHeightEffect(box.current, height.current);
    height.current = box.current.offsetHeight;
  }, [message]);
  return (
    <div ref={box} className="overflow-hidden">
      <p className="text-(length:--font-size-micro) leading-snug text-ink-3" role="status">
        {message}
      </p>
    </div>
  );
}

interface ComposerSubmitProps {
  publishMode: PublishMode;
  postId: string | null;
  profileCount: number;
  disabled: boolean;
  isSubmitting: boolean;
  providerError: string | undefined;
  onSubmit: () => void;
}

export function ComposerSubmit({
  publishMode,
  postId,
  profileCount,
  disabled,
  isSubmitting,
  providerError,
  onSubmit,
  docked = false,
}: ComposerSubmitProps & { docked?: boolean }) {
  const { t } = useI18n();
  const PublishModeIcon = PUBLISH_MODE_ICONS[publishMode];
  return (
    <Button
      type="button"
      variant={docked ? "island-solid" : "default"}
      size="sm"
      onClick={onSubmit}
      disabled={disabled}
      className="h-8 shrink-0 gap-1.5"
      title={publishMode === "draft" ? undefined : providerError}
    >
      {isSubmitting ? (
        <Loader2 className="size-3.5 animate-spin" />
      ) : (
        <PublishModeIcon className="size-3.5" />
      )}
      {submitLabel(publishMode, postId, profileCount, t)}
    </Button>
  );
}

export function ComposerActionBar({
  savedAt,
  isDirty,
  functionalConsent,
  submit,
  docked,
}: {
  docked: boolean;
  savedAt: string | null;
  isDirty: boolean;
  functionalConsent: boolean;
  submit: React.ReactNode;
}) {
  const header = useContext(ComposerHeaderContext);
  const status = (
    <SavedStatus savedAt={savedAt} isDirty={isDirty} functionalConsent={functionalConsent} />
  );
  if (docked) return status;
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
