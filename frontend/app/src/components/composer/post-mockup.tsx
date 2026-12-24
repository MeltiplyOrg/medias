import { createContext, useContext, useState } from "react";
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Heart,
  Image as ImageIcon,
  MessageCircle,
  Repeat2,
  Send,
  Share2,
  ThumbsUp,
  type LucideIcon,
} from "lucide-react";
import { AvatarGenerated } from "@medias/ui/avatar";
import { Button } from "@medias/ui/button";
import { DynamicIslandSwap } from "@medias/ui/dynamic-island";
import { cn } from "@medias/ui/utils";
import { MediaPreview } from "@/components/media/media-preview";
import { useI18n } from "@/lib/i18n";
import type { AttachmentEntry } from "./attachment-state";

export type MockupMedia = Pick<
  AttachmentEntry,
  "key" | "assetId" | "assetType" | "mimeType" | "name" | "previewUrl" | "assetStatus"
>;

const PresentationContext = createContext<{ full: boolean; placeholder?: string; when?: string }>({
  full: false,
});

export interface PostMockupProps {
  full?: boolean;
  placeholder?: string;
  when?: string;
  platform: string;
  author: string;
  picture?: string | null;
  title?: string;
  caption: string;
  attachments: readonly MockupMedia[];
}

function CarouselArrow({
  icon: Icon,
  label,
  className,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  className: string;
  onClick: () => void;
}) {
  return (
    <Button
      variant="ghost"
      size="icon"
      className={cn(
        "absolute top-1/2 size-6 -translate-y-1/2 rounded-full bg-island/60 text-island-ink hover:bg-island/80 hover:text-island-ink",
        className,
      )}
      aria-label={label}
      onClick={onClick}
    >
      <Icon className="size-3.5" aria-hidden="true" />
    </Button>
  );
}

function Media({
  attachments,
  className,
}: {
  attachments: readonly MockupMedia[];
  className: string;
}) {
  const { t } = useI18n();
  const [position, setPosition] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const index = Math.min(position, Math.max(attachments.length - 1, 0));
  const attachment = attachments[index];
  const empty = (
    <span className="flex size-full items-center justify-center text-ink-3">
      <ImageIcon className="size-6" aria-hidden="true" />
    </span>
  );
  return (
    <div data-mockup-media="" className={cn("relative w-full overflow-hidden bg-inset", className)}>
      {attachment ? (
        <DynamicIslandSwap id={attachment.key} direction={direction} className="size-full">
          <MediaPreview
            assetId={attachment.assetId ?? ""}
            assetType={attachment.assetType ?? "image"}
            hintPath={attachment.mimeType ?? attachment.name}
            fallbackSrc={attachment.previewUrl}
            enabled={attachment.assetId !== null && attachment.assetStatus === "ready"}
            alt={attachment.name || t("media")}
            className="size-full object-cover"
            empty={empty}
          />
        </DynamicIslandSwap>
      ) : (
        empty
      )}
      {attachments.length > 1 && (
        <>
          <span className="absolute right-2 top-2 rounded-full bg-island/70 px-2 text-(length:--font-size-micro) font-semibold tabular-nums text-island-ink">
            {index + 1}/{attachments.length}
          </span>
          <CarouselArrow
            icon={ChevronLeft}
            label={t("Previous")}
            className="left-1.5"
            onClick={() => {
              setDirection(-1);
              setPosition((index - 1 + attachments.length) % attachments.length);
            }}
          />
          <CarouselArrow
            icon={ChevronRight}
            label={t("Next")}
            className="right-1.5"
            onClick={() => {
              setDirection(1);
              setPosition((index + 1) % attachments.length);
            }}
          />
        </>
      )}
    </div>
  );
}

function Caption({
  text,
  className,
  lines = "line-clamp-6",
}: {
  text: string;
  className?: string;
  lines?: string;
}) {
  const { t } = useI18n();
  const { full, placeholder } = useContext(PresentationContext);
  return (
    <div className={className}>
      <p
        className={cn(
          "whitespace-pre-wrap break-words text-xs leading-relaxed",
          full ? "relative max-h-40 overflow-y-auto in-data-[layout=flow]:max-h-none" : lines,
          !text && "text-ink-3",
        )}
      >
        {text || (placeholder ?? t("Your caption appears here."))}
      </p>
    </div>
  );
}

function Author({
  author,
  picture,
  detail,
}: Pick<PostMockupProps, "author" | "picture"> & { detail?: string }) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <AvatarGenerated
        seed={author}
        imageSrc={picture}
        className="size-7 shrink-0 rounded-full border border-line bg-page"
      />
      <div className="min-w-0 leading-tight">
        <p className="truncate text-xs font-semibold">{author}</p>
        {detail && <p className="truncate text-(length:--font-size-micro) text-ink-3">{detail}</p>}
      </div>
    </div>
  );
}

function PostedAuthor({ author, picture }: Pick<PostMockupProps, "author" | "picture">) {
  const { t } = useI18n();
  const { when } = useContext(PresentationContext);
  return <Author author={author} picture={picture} detail={when ?? t("Just now")} />;
}

function Actions({ icons, className }: { icons: LucideIcon[]; className?: string }) {
  return (
    <div className={cn("flex items-center gap-3 text-ink-2", className)} aria-hidden="true">
      {icons.map((Icon, index) => (
        <Icon key={index} className="size-4" />
      ))}
    </div>
  );
}

function Instagram({ author, picture, caption, attachments }: PostMockupProps) {
  return (
    <>
      <div className="p-2.5">
        <Author author={author} picture={picture} />
      </div>
      <Media attachments={attachments} className="aspect-square" />
      <div className="flex justify-between px-2.5 pt-2.5">
        <Actions icons={[Heart, MessageCircle, Send]} />
        <Actions icons={[Bookmark]} />
      </div>
      <Caption text={caption} className="p-2.5" />
    </>
  );
}

function Facebook({ author, picture, caption, attachments }: PostMockupProps) {
  return (
    <>
      <div className="p-2.5">
        <PostedAuthor author={author} picture={picture} />
      </div>
      <Caption text={caption} className="px-2.5 pb-2.5" />
      {attachments.length > 0 && <Media attachments={attachments} className="aspect-4/3" />}
      <Actions
        icons={[ThumbsUp, MessageCircle, Share2]}
        className="justify-around border-t border-line-soft py-2"
      />
    </>
  );
}

function Threads({ author, picture, caption, attachments }: PostMockupProps) {
  return (
    <div className="flex flex-col gap-2 p-2.5">
      <Author author={author} picture={picture} />
      <div className="flex flex-col gap-2 pl-9">
        <Caption text={caption} />
        {attachments.length > 0 && (
          <Media attachments={attachments} className="aspect-4/5 rounded-card" />
        )}
        <Actions icons={[Heart, MessageCircle, Repeat2, Send]} />
      </div>
    </div>
  );
}

function TikTok({ author, picture, caption, attachments }: PostMockupProps) {
  return (
    <div className="relative mx-auto w-full max-w-56">
      <Media attachments={attachments} className="aspect-9/16" />
      <Actions
        icons={[Heart, MessageCircle, Bookmark, Share2]}
        className="absolute bottom-24 right-2 flex-col gap-4 rounded-full bg-surface/80 px-1.5 py-3"
      />
      <div className="absolute inset-x-2 bottom-2 flex flex-col gap-1 rounded-card bg-surface/85 p-2">
        <Author author={author} picture={picture} />
        <Caption text={caption} lines="line-clamp-2" />
      </div>
    </div>
  );
}

function YouTube({ author, picture, title, caption, attachments }: PostMockupProps) {
  const { t } = useI18n();
  return (
    <>
      <Media attachments={attachments} className="aspect-video" />
      <div className="flex flex-col gap-2 p-2.5">
        <p className={cn("line-clamp-2 text-sm font-semibold", !title?.trim() && "text-ink-3")}>
          {title?.trim() || t("Video title")}
        </p>
        <PostedAuthor author={author} picture={picture} />
        <Caption text={caption} lines="line-clamp-3" className="rounded-card bg-inset p-2" />
      </div>
    </>
  );
}

function Plain({ caption, attachments }: PostMockupProps) {
  return (
    <>
      {attachments.length > 0 && <Media attachments={attachments} className="aspect-4/3" />}
      <Caption text={caption} className="p-3" />
    </>
  );
}

function Layout(props: PostMockupProps) {
  switch (props.platform) {
    case "plain":
      return <Plain {...props} />;
    case "instagram":
      return <Instagram {...props} />;
    case "threads":
      return <Threads {...props} />;
    case "tiktok":
      return <TikTok {...props} />;
    case "youtube":
      return <YouTube {...props} />;
    default:
      return <Facebook {...props} />;
  }
}

export function PostMockup({ full = false, placeholder, when, ...props }: PostMockupProps) {
  return (
    <PresentationContext value={{ full, placeholder, when }}>
      <div
        data-layout={full && props.platform !== "tiktok" ? "flow" : undefined}
        className={cn(
          "relative overflow-y-auto rounded-screen bg-surface text-ink",
          !full && "max-h-[calc(100dvh-10rem)]",
        )}
      >
        <Layout {...props} />
      </div>
    </PresentationContext>
  );
}
