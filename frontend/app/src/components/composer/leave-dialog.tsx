import { Button } from "@meltiply/ui/button";
import { MorphingText } from "@meltiply/ui/morphing-text";
import {
  CenterAlertDialog,
  CenterAlertDialogCancel,
  CenterAlertDialogContent,
  CenterAlertDialogDescription,
  CenterAlertDialogFooter,
  CenterAlertDialogHeader,
  CenterAlertDialogTitle,
} from "@meltiply/ui/center-alert-dialog";
import { useI18n } from "@/lib/i18n";
import type { LeaveGuard } from "./use-leave-guard";

export function LeaveDialog({ guard }: { guard: LeaveGuard }) {
  const { t, language } = useI18n();
  const { isSaving } = guard;
  return (
    <CenterAlertDialog
      open={guard.isOpen}
      onOpenChange={(open) => {
        if (!open) guard.cancel();
      }}
    >
      <CenterAlertDialogContent>
        <CenterAlertDialogHeader>
          <CenterAlertDialogTitle>{t("Save this Post before leaving?")}</CenterAlertDialogTitle>
          <CenterAlertDialogDescription>
            {t(
              "This composition has unsaved changes that cannot be restored after you leave. Save it as a draft, discard it, or keep editing.",
            )}
          </CenterAlertDialogDescription>
        </CenterAlertDialogHeader>
        <CenterAlertDialogFooter>
          <CenterAlertDialogCancel disabled={isSaving}>{t("Keep editing")}</CenterAlertDialogCancel>
          <Button type="button" variant="destructive" disabled={isSaving} onClick={guard.proceed}>
            {t("Discard and continue")}
          </Button>
          <Button type="button" disabled={isSaving} onClick={() => void guard.saveAndProceed()}>
            <MorphingText
              value={isSaving ? t("Saving…") : t("Save draft and continue")}
              locale={language}
              morphDigits={false}
            />
          </Button>
        </CenterAlertDialogFooter>
      </CenterAlertDialogContent>
    </CenterAlertDialog>
  );
}
