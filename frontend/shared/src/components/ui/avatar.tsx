/*
 * DiceBear avatars: @dicebear/core, @dicebear/glass, @dicebear/identicon,
 * @dicebear/initials, @dicebear/lorelei, @dicebear/lorelei-neutral,
 * @dicebear/notionists, @dicebear/notionists-neutral, @dicebear/open-peeps,
 * @dicebear/pixel-art, @dicebear/pixel-art-neutral, @dicebear/rings,
 * @dicebear/shapes, and @dicebear/thumbs. Designs are CC0 1.0; code is MIT.
 */
import * as React from "react";
import { createAvatar } from "@dicebear/core";
import * as identiconStyle from "@dicebear/identicon";
import * as initialsStyle from "@dicebear/initials";
import * as notionistsNeutralStyle from "@dicebear/notionists-neutral";
import * as glassStyle from "@dicebear/glass";
import * as loreleiStyle from "@dicebear/lorelei";
import * as loreleiNeutralStyle from "@dicebear/lorelei-neutral";
import * as notionistsStyle from "@dicebear/notionists";
import * as openPeepsStyle from "@dicebear/open-peeps";
import * as pixelArtStyle from "@dicebear/pixel-art";
import * as pixelArtNeutralStyle from "@dicebear/pixel-art-neutral";
import * as ringsStyle from "@dicebear/rings";
import * as shapesStyle from "@dicebear/shapes";
import * as thumbsStyle from "@dicebear/thumbs";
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

export type GeneratedAvatarStyle =
  | "glass"
  | "identicon"
  | "initials"
  | "lorelei"
  | "lorelei-neutral"
  | "notionists"
  | "notionists-neutral"
  | "open-peeps"
  | "pixel-art"
  | "pixel-art-neutral"
  | "rings"
  | "shapes"
  | "thumbs";

const generatedAvatarStyles = {
  glass: glassStyle,
  identicon: identiconStyle,
  initials: initialsStyle,
  lorelei: loreleiStyle,
  "lorelei-neutral": loreleiNeutralStyle,
  notionists: notionistsStyle,
  "notionists-neutral": notionistsNeutralStyle,
  "open-peeps": openPeepsStyle,
  "pixel-art": pixelArtStyle,
  "pixel-art-neutral": pixelArtNeutralStyle,
  rings: ringsStyle,
  shapes: shapesStyle,
  thumbs: thumbsStyle,
} as const;

const AVATAR_FILLS = ["bcd6f7", "f7c8bc", "f5e3a8", "e3e3e3"];

function avatarFill(seed: string): string {
  let hash = 0;
  for (const character of seed) hash = (hash * 31 + (character.codePointAt(0) ?? 0)) >>> 0;
  return AVATAR_FILLS[hash % AVATAR_FILLS.length] ?? "e3e3e3";
}

type AvatarGeneratedProps = Omit<AvatarProps, "children"> & {
  avatarStyle?: GeneratedAvatarStyle;
  backgroundColor?: string;
  imageSrc?: string | null;
  label?: string;
  seed: string;
};

export const AvatarGenerated = React.forwardRef<HTMLSpanElement, AvatarGeneratedProps>(
  (
    { avatarStyle = "lorelei", backgroundColor, className, imageSrc, label, seed, ...props },
    ref,
  ) => {
    const src = React.useMemo(
      () =>
        `data:image/svg+xml;utf8,${encodeURIComponent(
          createAvatar(generatedAvatarStyles[avatarStyle], {
            backgroundColor: [backgroundColor ?? avatarFill(seed)],
            seed,
            size: 96,
          }).toString(),
        )}`,
      [avatarStyle, backgroundColor, seed],
    );
    const generated = (
      <img
        src={src}
        alt={imageSrc ? "" : (label ?? "")}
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
