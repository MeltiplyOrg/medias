import { TabsList, TabsTrigger } from "@medias/ui/tabs";
import { ProfileFace } from "@/components/workspace/profile-face";
import { useWorkspace } from "@/context/workspace.context";
import { useI18n } from "@/lib/i18n";
import type { PublishingQueue } from "@/types";

export function QueueTabs({
  queues,
  showProfile,
}: {
  queues: readonly PublishingQueue[];
  showProfile: boolean;
}) {
  const { t } = useI18n();
  const { brandProfiles } = useWorkspace();
  const names = new Map(brandProfiles.map((profile) => [profile.id, profile.name]));
  return (
    <div className="relative min-w-0 overflow-x-auto overscroll-x-contain">
      <TabsList aria-label={t("Publishing Queues")} className="w-max">
        {queues.map((queue) => {
          const profile = names.get(queue.brand_profile_id) ?? "";
          return (
            <TabsTrigger key={queue.id} value={queue.id} className="gap-1.5 whitespace-nowrap">
              {showProfile && <ProfileFace name={profile} className="size-4" />}
              {queue.name}
              {showProfile && <span className="sr-only">, {profile}</span>}
            </TabsTrigger>
          );
        })}
      </TabsList>
    </div>
  );
}
