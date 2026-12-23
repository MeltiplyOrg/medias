import { Copy } from "lucide-react";
import { Button } from "@medias/ui/button";
import {
  CenterDialog,
  CenterDialogContent,
  CenterDialogDescription,
  CenterDialogFooter,
  CenterDialogHeader,
  CenterDialogTitle,
} from "@medias/ui/center-dialog";
import { copyText } from "@medias/ui/copy-text";
import { toast } from "@medias/ui/toast";

import { useI18n } from "@/lib/i18n";

function copyWithToast(value: string, t: (message: string) => string): void {
  void copyText(value)
    .then(() => toast(t("Copied to clipboard"), { description: t("Copied"), variant: "success" }))
    .catch(() =>
      toast(t("Could not copy"), {
        description: t("Select the value and copy it manually."),
        variant: "error",
      }),
    );
}

function ApiSnippetSection({
  heading,
  copyLabel,
  value,
  display,
}: {
  heading: string;
  copyLabel: string;
  value: string;
  display: string;
}) {
  const { t } = useI18n();
  return (
    <section className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-ink">{heading}</h3>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={copyLabel}
          onClick={() => copyWithToast(value, t)}
        >
          <Copy className="size-3.5" aria-hidden="true" />
          {t("Copy")}
        </Button>
      </div>
      <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-control border border-line bg-inset p-2.5 font-mono text-xs text-ink-2">
        <code>{display}</code>
      </pre>
    </section>
  );
}

export interface LogsApiDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  restPath: string;
  curlCommand: string;
  fullUrl: string;
}

export function LogsApiDialog({
  open,
  onOpenChange,
  restPath,
  curlCommand,
  fullUrl,
}: LogsApiDialogProps) {
  const { t } = useI18n();
  return (
    <CenterDialog open={open} onOpenChange={onOpenChange}>
      <CenterDialogContent closeLabel={t("Close")} className="max-w-2xl">
        <CenterDialogHeader>
          <CenterDialogTitle>{t("Logs API")}</CenterDialogTitle>
          <CenterDialogDescription>
            {t(
              "Use these with a workspace API key. Replace the placeholders before running the request.",
            )}
          </CenterDialogDescription>
        </CenterDialogHeader>
        <div className="space-y-4">
          <ApiSnippetSection
            heading={t("Request URL")}
            copyLabel={t("Copy REST URL")}
            value={fullUrl}
            display={`GET ${restPath}`}
          />
          <ApiSnippetSection
            heading={t("cURL")}
            copyLabel={t("Copy cURL")}
            value={curlCommand}
            display={curlCommand}
          />
        </div>
        <CenterDialogFooter>
          <Button type="button" onClick={() => onOpenChange(false)}>
            {t("Close")}
          </Button>
        </CenterDialogFooter>
      </CenterDialogContent>
    </CenterDialog>
  );
}
