import { AvatarGenerated } from "@medias/ui/avatar";
import { PlatformIcon } from "@/components/primitives/platform-icon";
import { platformDisplayName } from "@/lib/platforms";
import { cn } from "@medias/ui/utils";

export function ChannelAvatar({
  provider,
  channelName,
  picture,
  size = "default",
}: {
  provider: string;
  channelName: string;
  picture?: string | null;
  size?: "default" | "card";
}) {
  return (
    <span className={cn("relative flex shrink-0", size === "card" ? "size-12" : "size-9")}>
      <AvatarGenerated
        seed={channelName}
        imageSrc={picture}
        className={cn(
          "size-full border border-line bg-page",
          size === "card" ? "rounded-(--radius-control)" : "rounded-full",
        )}
      />
      <span
        role="img"
        aria-label={platformDisplayName(provider)}
        className="absolute -bottom-0.5 -right-0.5 flex size-4 items-center justify-center rounded-full bg-surface ring-2 ring-surface"
      >
        <PlatformIcon provider={provider} className="size-2.5" />
      </span>
    </span>
  );
}
