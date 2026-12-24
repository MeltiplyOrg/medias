import { Journey } from "@medias/ui/journey";
import { useI18n } from "@/lib/i18n";

export function SetupProgress({
  path,
  current,
  onSelect,
}: {
  path: "owner" | "signup";
  current: number;
  onSelect?: (index: number) => void;
}) {
  const { t } = useI18n();
  const steps =
    path === "owner"
      ? [t("You"), t("Workspace"), t("Secret"), t("Reports"), t("Start")]
      : [t("You"), t("Workspace"), t("Verify"), t("Start")];
  return (
    <div className="-mx-4 sm:mx-0">
      <Journey
        label={t("Setup progress")}
        steps={steps.map((label, index) => ({ id: String(index), label, detail: null }))}
        current={current}
        tone="accent"
        progress={0}
        unfinished
        onSelect={onSelect ?? (() => {})}
      />
    </div>
  );
}
