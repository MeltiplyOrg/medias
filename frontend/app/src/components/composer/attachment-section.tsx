import type React from "react";
import { useRef, useState } from "react";
import { Image as ImageIcon, Plus } from "lucide-react";
import { Button } from "@medias/ui/button";
import { Input } from "@medias/ui/input";
import { toast } from "@medias/ui/toast";
import { useSessionScope } from "@/hooks/use-session-scope";
import { useI18n } from "@/lib/i18n";
import { AttachmentTile } from "./attachment-tile";
import { ComposerSection } from "./composer-section";
import type { Attachments } from "./use-attachments";

interface AttachmentSectionProps {
  attachments: Attachments;
  hasOwner: boolean;
  mediaRejection: string | null;
  pollAssets: boolean;
}

function AttachmentGrid({
  attachments,
  hasOwner,
  pollAssets,
  onPick,
}: AttachmentSectionProps & { onPick: (replaceKey: string | null) => void }) {
  const { t } = useI18n();
  const { isSignedIn } = useSessionScope();
  const rows = attachments.attachments;
  return (
    <div className="grid grid-cols-2 gap-3 pointer-coarse:grid-cols-1 @sm:grid-cols-3 pointer-coarse:@sm:grid-cols-2 @xl:grid-cols-4 pointer-coarse:@xl:grid-cols-3">
      {rows.map((attachment, index) => (
        <AttachmentTile
          key={attachment.key}
          attachment={attachment}
          index={index}
          count={rows.length}
          attachments={attachments}
          pollAsset={pollAssets}
          canReplace={hasOwner}
          onReplace={() => onPick(attachment.key)}
        />
      ))}
      <Button
        type="button"
        variant="outline"
        onClick={() => onPick(null)}
        disabled={!hasOwner || !isSignedIn}
        className="aspect-square h-auto w-full pointer-coarse:aspect-video flex-col gap-1.5 rounded-control border-dashed font-normal text-ink-3 hover:text-ink"
      >
        <Plus className="size-4" />
        <span className="text-(length:--font-size-micro)">{t("Add Media")}</span>
      </Button>
    </div>
  );
}

function EmptyAttachmentState({
  disabled,
  onPick,
}: {
  disabled: boolean;
  onPick: () => void;
}): React.ReactElement {
  const { t } = useI18n();
  return (
    <Button
      type="button"
      variant="bare"
      disabled={disabled}
      onClick={onPick}
      className="h-auto w-full flex-col gap-1.5 py-4 text-(length:--font-size-micro) font-normal text-ink-3 hover:text-ink"
    >
      <ImageIcon className="size-4" aria-hidden="true" />
      {t("Add Media")}
    </Button>
  );
}

function AttachmentDropZone({
  onFiles,
  children,
}: {
  onFiles: (files: File[]) => void;
  children: React.ReactNode;
}) {
  const [isDragActive, setDragActive] = useState(false);
  return (
    <div
      onDragOver={(event: React.DragEvent<HTMLDivElement>) => {
        event.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={() => setDragActive(false)}
      onDrop={(event: React.DragEvent<HTMLDivElement>) => {
        event.preventDefault();
        setDragActive(false);
        onFiles(Array.from(event.dataTransfer.files));
      }}
      className={`rounded-control border border-dashed p-3 transition-colors ${
        isDragActive ? "border-foreground bg-inset" : "border-line"
      }`}
    >
      {children}
    </div>
  );
}

export function AttachmentSection(props: AttachmentSectionProps) {
  const { attachments, hasOwner } = props;
  const { t } = useI18n();
  const { isSignedIn } = useSessionScope();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const replaceTargetRef = useRef<string | null>(null);
  const count = attachments.attachments.length;
  const pick = (replaceKey: string | null) => {
    replaceTargetRef.current = replaceKey;
    fileInputRef.current?.click();
  };
  const rejectMedia = () => {
    if (!props.mediaRejection) return false;
    toast(props.mediaRejection, { variant: "error" });
    return true;
  };
  const handleFilesSelected = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    const replaceKey = replaceTargetRef.current;
    replaceTargetRef.current = null;
    if (files.length > 0 && rejectMedia()) return;
    attachments.addFiles(files, replaceKey);
  };
  return (
    <ComposerSection icon={ImageIcon} title={t("Attached Media ({count})", { count })}>
      <AttachmentDropZone
        onFiles={(files) => {
          if (files.length > 0 && rejectMedia()) return;
          attachments.dropFiles(files);
        }}
      >
        {count > 0 && <AttachmentGrid {...props} onPick={pick} />}
        {count === 0 && (
          <EmptyAttachmentState disabled={!hasOwner || !isSignedIn} onPick={() => pick(null)} />
        )}
        <Input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp,video/mp4"
          className="hidden"
          aria-label={t("Add Media")}
          onChange={handleFilesSelected}
        />
      </AttachmentDropZone>
    </ComposerSection>
  );
}
