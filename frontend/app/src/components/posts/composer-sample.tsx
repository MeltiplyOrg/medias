import { CalendarDays, Image as ImageIcon, Layers, Send } from "lucide-react";
import { Button } from "@medias/ui/button";
import { Card } from "@medias/ui/card";
import { Textarea } from "@medias/ui/textarea";
import { ComposerSection } from "@/components/composer/composer-section";
import { useI18n } from "@/lib/i18n";

const SAMPLE_DESTINATIONS = ["first", "second", "third"] as const;

export function ComposerSample() {
  const { t } = useI18n();
  return (
    <div className="@container flex h-full min-h-0 min-w-0 flex-col gap-5">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-6 overflow-hidden @4xl:flex-row @4xl:items-stretch">
        <div className="flex min-w-0 shrink-0 flex-col gap-6 @4xl:flex-1 @4xl:shrink @4xl:pr-2">
          <ComposerSection icon={Layers} title={t("Shared Content")}>
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <Textarea className="min-h-36 resize-none" readOnly />
                <div className="flex justify-end text-(length:--font-size-micro)">
                  <span className="font-mono">
                    {t("{count}/{limit} characters", { count: 0, limit: 500 })}
                  </span>
                </div>
              </div>
              <ComposerSection
                icon={ImageIcon}
                title={t("Attached Media ({count})", { count: 0 })}
                action={
                  <Button variant="ghost" size="sm" className="h-7 gap-1.5 px-2">
                    <ImageIcon className="size-3.5" />
                    {t("Add Media")}
                  </Button>
                }
              >
                <div className="rounded-control border border-dashed border-line p-3">
                  <div className="h-20" skullet-block="" />
                </div>
              </ComposerSection>
            </div>
          </ComposerSection>
        </div>
        <div className="flex min-w-0 flex-col gap-3 @4xl:w-85 @4xl:shrink-0 @4xl:border-l @4xl:border-line @4xl:pr-1 @4xl:pl-6">
          {SAMPLE_DESTINATIONS.map((destination) => (
            <Card key={destination} className="h-23 shrink-0" skullet-block="" />
          ))}
          <ComposerSection icon={Send} title={t("Publishing")}>
            <Button variant="outline" className="w-full">
              <CalendarDays className="size-3.5" />
              {t("Schedule")}
            </Button>
          </ComposerSection>
        </div>
      </div>
    </div>
  );
}
