import React from "react";
import { Share2 } from "lucide-react";
import { resolvePlatformIconSpec } from "@medias/ui/platform-icons";
import { cn } from "@medias/ui/utils";

export interface PlatformIconProps {
  provider: string;
  className?: string;
  surface?: "light" | "dark";
}

export const PlatformIcon = React.memo(function PlatformIcon({
  provider,
  className = "size-4",
  surface,
}: PlatformIconProps) {
  const spec = resolvePlatformIconSpec(provider);
  if (!spec) return <Share2 aria-hidden="true" className={cn(className, "text-ink-3")} />;

  return (
    <span
      aria-hidden="true"
      className={cn("inline-flex shrink-0 items-center justify-center", className)}
    >
      {surface ? (
        <img
          src={surface === "dark" ? (spec.darkSrc ?? spec.lightSrc) : spec.lightSrc}
          alt=""
          draggable={false}
          className="size-full object-contain"
        />
      ) : (
        <>
          <img
            src={spec.lightSrc}
            alt=""
            decoding="async"
            draggable={false}
            className={cn("size-full object-contain", spec.darkSrc && "dark:hidden")}
          />
          {spec.darkSrc && (
            <img
              src={spec.darkSrc}
              alt=""
              draggable={false}
              className="hidden size-full object-contain dark:block"
            />
          )}
        </>
      )}
    </span>
  );
});
