/*
 * DiceBear avatars: @dicebear/core and @dicebear/lorelei.
 * Lorelei by Lisa Wischofsky, CC0 1.0; code is MIT.
 */
import * as React from "react";
import { createAvatar } from "@dicebear/core";
import * as loreleiStyle from "@dicebear/lorelei";
import {
  Avatar as AvatarPrimitive,
  AvatarFallback as AvatarFallbackPrimitive,
  AvatarImage as AvatarImagePrimitive,
} from "@ui-sdk/react/avatar";
import { cn } from "@medias/ui/utils";

type AvatarProps = Omit<React.ComponentPropsWithoutRef<typeof AvatarPrimitive>, "className"> & {
  className?: string;
};

export const Avatar = React.forwardRef<HTMLSpanElement, AvatarProps>(
  ({ className, ...props }, ref) => (
    <AvatarPrimitive
      ref={ref}
      className={cn(
        "relative flex size-9 shrink-0 overflow-hidden rounded-full border border-border",
        className,
      )}
      {...props}
    />
  ),
);
Avatar.displayName = "Avatar";

type AvatarImageProps = Omit<
  React.ComponentPropsWithoutRef<typeof AvatarImagePrimitive>,
  "className"
> & {
  className?: string;
};

export const AvatarImage = React.forwardRef<HTMLImageElement, AvatarImageProps>(
  ({ className, ...props }, ref) => (
    <AvatarImagePrimitive
      ref={ref}
      className={cn("aspect-square size-full object-cover", className)}
      {...props}
    />
  ),
);
AvatarImage.displayName = "AvatarImage";

type AvatarFallbackProps = Omit<
  React.ComponentPropsWithoutRef<typeof AvatarFallbackPrimitive>,
  "className"
> & {
  className?: string;
};

export const AvatarFallback = React.forwardRef<HTMLSpanElement, AvatarFallbackProps>(
  ({ className, ...props }, ref) => (
    <AvatarFallbackPrimitive
      ref={ref}
      className={cn(
        "flex size-full items-center justify-center rounded-full bg-muted font-mono text-xs text-muted-foreground",
        className,
      )}
      {...props}
    />
  ),
);
AvatarFallback.displayName = "AvatarFallback";

const AVATAR_FILLS = ["bcd6f7", "f7c8bc", "f5e3a8", "e3e3e3"];

function avatarFill(seed: string): string {
  let hash = 0;
  for (const character of seed) hash = (hash * 31 + (character.codePointAt(0) ?? 0)) >>> 0;
  return AVATAR_FILLS[hash % AVATAR_FILLS.length] ?? "e3e3e3";
}

const drawnAvatars = new Map<string, string>();

function drawnAvatar(seed: string, fill: string): string {
  const key = `${fill}:${seed}`;
  const drawn = drawnAvatars.get(key);
  if (drawn) return drawn;
  const src = `data:image/svg+xml;utf8,${encodeURIComponent(
    createAvatar(loreleiStyle, { backgroundColor: [fill], seed, size: 96 }).toString(),
  )}`;
  drawnAvatars.set(key, src);
  return src;
}

type AvatarGeneratedProps = Omit<AvatarProps, "children"> & {
  backgroundColor?: string;
  imageSrc?: string | null;
  label?: string;
  seed: string;
};

export const AvatarGenerated = React.forwardRef<HTMLSpanElement, AvatarGeneratedProps>(
  ({ backgroundColor, className, imageSrc, label, seed, ...props }, ref) => {
    const src = drawnAvatar(seed, backgroundColor ?? avatarFill(seed));
    const generated = (
      <img
        src={src}
        alt={label ?? ""}
        className="aspect-square size-full object-cover"
        draggable={false}
      />
    );

    return (
      <Avatar ref={ref} className={className} {...props}>
        {imageSrc ? (
          <>
            <AvatarImage src={imageSrc} alt={label ?? ""} />
            <AvatarFallback>{generated}</AvatarFallback>
          </>
        ) : (
          generated
        )}
      </Avatar>
    );
  },
);
AvatarGenerated.displayName = "AvatarGenerated";
