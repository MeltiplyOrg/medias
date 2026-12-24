import { Check, Minus } from "lucide-react";
import { cn } from "@medias/ui/utils";
import { useI18n } from "@/lib/i18n";
import type { ReportingChoices } from "@/components/settings/reporting-disclosure";
import { StageWindow } from "./stage-window";

function ReportSection({
  title,
  lines,
  sending,
}: {
  title: string;
  lines: readonly string[];
  sending: boolean;
}) {
  const { t } = useI18n();
  const Mark = sending ? Check : Minus;
  return (
    <div
      className={cn(
        "rounded-card border px-3 py-2.5 transition duration-500 ease-(--ease-spring) motion-reduce:transition-none",
        sending ? "border-accent bg-accent-tint" : "scale-95 border-line opacity-60",
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-semibold">{title}</p>
        <span
          className={cn(
            "flex shrink-0 items-center gap-1 text-xs",
            sending ? "text-accent" : "text-ink-3",
          )}
        >
          <Mark className="size-3.5" />
          {sending ? t("Sending") : t("Not sending")}
        </span>
      </div>
      <p className="pt-1 text-xs leading-relaxed text-ink-2">{lines.join(" · ")}</p>
    </div>
  );
}

export function ReportWindow({ choices }: { choices: ReportingChoices }) {
  const { t } = useI18n();
  return (
    <StageWindow spot="report" className="top-40 left-136 w-112">
      <ReportSection
        title={t("Usage statistics")}
        sending={choices.usage}
        lines={[
          t("Channels"),
          t("Posts"),
          t("Distributions"),
          t("Views"),
          t("Reactions"),
          t("Comments"),
          t("Shares"),
        ]}
      />
      <ReportSection
        title={t("Diagnostic reports")}
        sending={choices.diagnostics}
        lines={[t("Failure category"), t("App version"), t("Release locations")]}
      />
    </StageWindow>
  );
}
