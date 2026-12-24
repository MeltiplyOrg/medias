import { ArrowRight, Share2, UserRoundPlus } from "lucide-react";
import { Button } from "@medias/ui/button";
import type { StageView } from "@/components/stage/workspace-stage";
import { useI18n } from "@/lib/i18n";

export function ReadyScreen({
  onDone,
  onPreview,
  pending,
}: {
  onDone: (destination: string) => void;
  onPreview: (view: StageView) => void;
  pending: boolean;
}): React.ReactElement {
  const { t } = useI18n();
  const preview = (view: StageView) => ({
    onPointerEnter: () => onPreview(view),
    onFocus: () => onPreview(view),
  });
  const next = [
    {
      view: "channels",
      destination: "/channels",
      variant: "default",
      icon: Share2,
      label: pending ? t("Finishing setup…") : t("Connect a Channel"),
    },
    {
      view: "members",
      destination: "/settings?section=administration",
      variant: "outline",
      icon: UserRoundPlus,
      label: t("Invite a teammate"),
    },
  ] as const;
  return (
    <div className="space-y-3">
      {next.map(({ view, destination, variant, icon: Icon, label }) => (
        <Button
          key={view}
          type="button"
          variant={variant}
          size="lg"
          className="h-auto w-full justify-between gap-4 px-4 py-3"
          disabled={pending}
          onClick={() => onDone(destination)}
          {...preview(view)}
        >
          <span className="flex items-center gap-1">
            <Icon className="size-3.5" aria-hidden="true" />
            {label}
          </span>
          <ArrowRight className="size-4" aria-hidden="true" />
        </Button>
      ))}
      <Button
        type="button"
        variant="ghost"
        size="lg"
        className="w-full"
        disabled={pending}
        onClick={() => onDone("/posts")}
        {...preview("posts")}
      >
        {pending ? t("Finishing setup…") : t("Enter the Workspace")}
      </Button>
    </div>
  );
}
