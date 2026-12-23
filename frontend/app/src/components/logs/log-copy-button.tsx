import { useCallback } from "react";
import { Copy } from "lucide-react";
import { Button } from "@medias/ui/button";
import { copyText } from "@medias/ui/copy-text";
import { toast } from "@medias/ui/toast";

import { useI18n } from "@/lib/i18n";

type Translate = (message: string) => string;

export function copyLogValueToClipboard(value: string, t: Translate): void {
  void copyText(value)
    .then(() => {
      toast(t("Copied to clipboard"), { description: t("Copied"), variant: "success" });
    })
    .catch(() => {
      toast(t("Could not copy"), {
        description: t("Select the value and copy it manually."),
        variant: "error",
      });
    });
}

export function CopyButton({ value, label }: { value: string; label: string }) {
  const { t } = useI18n();
  const copy = useCallback(() => copyLogValueToClipboard(value, t), [t, value]);
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={t("Copy {label}", { label })}
      title={t("Copy {label}", { label })}
      onClick={copy}
      className="size-6 shrink-0 rounded-xs text-ink-3 hover:bg-hover hover:text-ink"
    >
      <Copy className="size-3" aria-hidden="true" />
    </Button>
  );
}
