import { Layers } from "lucide-react";
import { AvatarGenerated } from "@medias/ui/avatar";
import { cn } from "@medias/ui/utils";

export function ProfileFace({ name, className }: { name: string | null; className?: string }) {
  if (name === null) {
    return (
      <span
        aria-hidden="true"
        className={cn(
          "flex shrink-0 items-center justify-center rounded-full bg-inset text-ink-3",
          className,
        )}
      >
        <Layers className="size-3" />
      </span>
    );
  }
  return <AvatarGenerated seed={name} className={cn("shrink-0", className)} aria-hidden="true" />;
}
