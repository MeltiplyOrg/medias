import React, { useState } from "react";
import { Copy, Download } from "lucide-react";
import { Button } from "@meltiply/ui/button";
import { copyText } from "@meltiply/ui/copy-text";
import { useI18n } from "@/lib/i18n";

function downloadTextFile(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function BackupCodesPanel({
  busy,
  codes,
}: {
  busy: boolean;
  codes: readonly string[];
}): React.ReactElement {
  const { t } = useI18n();
  const [copyOutcome, setCopyOutcome] = useState<{
    codesText: string;
    outcome: "copied" | "failed";
  } | null>(null);
  const codesText = codes.join("\n");
  const visibleCopyOutcome = copyOutcome?.codesText === codesText ? copyOutcome.outcome : null;

  const copyBackupCodes = async () => {
    try {
      await copyText(codesText);
      setCopyOutcome({ codesText, outcome: "copied" });
    } catch {
      setCopyOutcome({ codesText, outcome: "failed" });
    }
  };
  const downloadBackupCodes = () => {
    downloadTextFile(
      "meltiply-backup-codes.txt",
      `${t("Meltiply backup codes")}\n\n${codesText}\n\n${t("Each code works once. Keep these codes private.")}`,
    );
  };

  return (
    <div className="space-y-2">
      <h3 className="text-sm font-medium text-ink">{t("Save your backup codes")}</h3>
      <p className="text-xs text-ink-2">
        {t(
          "Store these somewhere safe before continuing. Each code works once. New codes invalidate the previous set.",
        )}
      </p>
      <pre className="select-text rounded-control border border-line bg-inset p-3 font-mono text-sm text-ink">
        {codesText}
      </pre>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={busy || codes.length === 0}
          onClick={() => void copyBackupCodes()}
        >
          <Copy className="size-4" aria-hidden="true" />
          {t("Copy backup codes")}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={busy || codes.length === 0}
          onClick={downloadBackupCodes}
        >
          <Download className="size-4" aria-hidden="true" />
          {t("Download backup codes")}
        </Button>
      </div>
      {visibleCopyOutcome === "copied" && (
        <p role="status" className="text-xs text-ink-2">
          {t("Backup codes copied.")}
        </p>
      )}
      {visibleCopyOutcome === "failed" && (
        <p role="status" className="text-xs text-red">
          {t("Could not copy backup codes. Select and copy them manually.")}
        </p>
      )}
    </div>
  );
}
