import React from "react";

import { useSessionScope } from "@/hooks/use-session-scope";
import { useAsset, useAssetPreviewUrl } from "@/lib/queries";
import { isVideoPath } from "@/lib/media";
import { cn } from "@medias/ui/utils";

interface MediaPreviewSource {
  assetId: string;
  assetType?: string;
  hintPath?: string;
  fallbackSrc?: string;
  enabled?: boolean;
  deferred?: boolean;
}

function useMediaPreview(source: MediaPreviewSource) {
  const scope = useSessionScope();
  const assetQuery = useAsset(scope, source.assetId, source.assetType === undefined);
  const ready = source.enabled ?? true;
  const previewQuery = useAssetPreviewUrl(scope, source.assetId, ready && !source.deferred);
  const assetType = source.assetType ?? assetQuery.data?.asset_type;
  const src = previewQuery.data?.url ?? source.fallbackSrc ?? "";
  const isVideo =
    assetType === "video" || (assetType === undefined && isVideoPath(source.hintPath ?? ""));
  const waiting = !src && ready && (Boolean(source.deferred) || previewQuery.isLoading);
  return { src, isVideo, waiting };
}

export interface MediaPreviewProps extends MediaPreviewSource {
  className?: string;
  videoClassName?: string;
  alt: string;
  empty: React.ReactNode;
}

export function MediaPreview({
  className,
  videoClassName,
  alt,
  empty,
  ...source
}: MediaPreviewProps): React.ReactElement {
  const { src, isVideo, waiting } = useMediaPreview(source);
  if (isVideo) {
    return (
      <video src={src || undefined} className={cn(className, videoClassName)} preload="metadata" />
    );
  }
  if (src) {
    return (
      <img
        src={src}
        alt={alt}
        className={cn(
          "transition-opacity duration-300 motion-reduce:transition-none starting:opacity-0",
          className,
        )}
        loading="lazy"
      />
    );
  }
  return <>{waiting ? null : empty}</>;
}
