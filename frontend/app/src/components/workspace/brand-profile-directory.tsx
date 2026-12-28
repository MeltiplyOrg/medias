import { Pencil } from "lucide-react";
import { Button } from "@medias/ui/button";
import { MorphingText } from "@medias/ui/morphing-text";
import { Card } from "@medias/ui/card";
import { CreateSlot } from "@medias/ui/create-slot";
import { Empty, EmptyDescription } from "@medias/ui/empty";
import { cn } from "@medias/ui/utils";
import { Trans, useI18n } from "@/lib/i18n";
import { ProfileFace } from "@/components/workspace/profile-face";
import { brandProfileColorClass, type BrandProfile } from "@/types";

function ProfileCard({
  profile,
  channelCount,
  onViewChannels,
  onEdit,
}: {
  profile: BrandProfile;
  channelCount: number;
  onViewChannels: (id: string) => void;
  onEdit?: (profile: BrandProfile) => void;
}) {
  const { t, language } = useI18n();
  return (
    <Card className="relative transition-colors hover:border-line-strong has-focus-visible:border-accent">
      <Button
        variant="bare"
        className="h-full w-full justify-start gap-3 whitespace-normal p-3 pr-12 text-left font-normal"
        onClick={() => onViewChannels(profile.id)}
      >
        <ProfileFace name={profile.name} className="size-10" />
        <span className="min-w-0 space-y-0.5">
          <span className="flex min-w-0 items-center gap-2">
            <span className="truncate text-(length:--font-size-ui) font-semibold">
              {profile.name}
            </span>
            <span
              className={cn("size-2 shrink-0 rounded-chip", brandProfileColorClass(profile.color))}
              aria-hidden="true"
            />
          </span>
          {profile.description && (
            <span className="block truncate text-xs text-ink-2">{profile.description}</span>
          )}
          <span className="block text-xs text-ink-3">
            <Trans
              message="{count} connected accounts"
              values={{
                count: <MorphingText value={channelCount} locale={language} />,
              }}
            />
          </span>
        </span>
      </Button>
      {onEdit && (
        <Button
          variant="ghost"
          size="icon"
          className="absolute top-2 right-2"
          aria-label={t("Edit {name}", { name: profile.name })}
          onClick={() => onEdit(profile)}
        >
          <Pencil className="size-3.5" />
        </Button>
      )}
    </Card>
  );
}

export function BrandProfileDirectory({
  profiles,
  channelCounts,
  onViewChannels,
  onEdit,
  onCreate,
}: {
  profiles: readonly BrandProfile[];
  channelCounts: ReadonlyMap<string, number>;
  onViewChannels: (id: string) => void;
  onEdit?: (profile: BrandProfile) => void;
  onCreate?: () => void;
}) {
  const { t } = useI18n();
  if (profiles.length === 0 && !onCreate)
    return (
      <Empty className="border-0">
        <EmptyDescription>
          {t("No Brand Profiles yet. Ask a workspace admin to create one.")}
        </EmptyDescription>
      </Empty>
    );
  return (
    <div className="@container">
      <div className="grid gap-3 @2xl:grid-cols-2 @4xl:grid-cols-3">
        {profiles.map((profile) => (
          <ProfileCard
            key={profile.id}
            profile={profile}
            channelCount={channelCounts.get(profile.id) ?? 0}
            onViewChannels={onViewChannels}
            onEdit={onEdit}
          />
        ))}
        {onCreate && (
          <CreateSlot
            layout="tile"
            className="min-h-24"
            label={t("Create new Brand Profile")}
            onClick={onCreate}
          />
        )}
      </div>
    </div>
  );
}
