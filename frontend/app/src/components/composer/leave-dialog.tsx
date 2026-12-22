import { MorphingText } from "@medias/ui/morphing-text";
import { IslandConfirm } from "@/components/layout/island-confirm";
import { useI18n } from "@/lib/i18n";
import type { LeaveGuard } from "./use-leave-guard";

export function LeaveDialog({ guard }: { guard: LeaveGuard }) {
  const { t, language } = useI18n();
  const { isSaving } = guard;
  return (
    <IslandConfirm
      open={guard.isOpen}
      title={t("Save this Post before leaving?")}
      description={t(
        "This composition has unsaved changes. Save it as a draft before leaving, discard it, or keep editing.",
      )}
      cancelLabel={t("Keep editing")}
      confirmLabel={t("Discard and continue")}
      extraAction={{
        label: (
          <MorphingText
            value={isSaving ? t("Saving…") : t("Save draft and continue")}
            locale={language}
            morphDigits={false}
          />
        ),
        onSelect: () => void guard.saveAndProceed(),
      }}
      busy={isSaving}
      onCancel={guard.cancel}
      onConfirm={guard.proceed}
    />
  );
}
