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
    <TabsList aria-label={t("Publishing Queues")}>
      {queues.map((queue) => {
        const profile = names.get(queue.brand_profile_id) ?? "";
        return (
          <TabsTrigger key={queue.id} value={queue.id} className="shrink-0 gap-1.5">
            {showProfile && <ProfileFace name={profile} className="size-4" />}
            {queue.name}
            {showProfile && <span className="sr-only">, {profile}</span>}
          </TabsTrigger>
        );
      })}
    </TabsList>
  );
}
