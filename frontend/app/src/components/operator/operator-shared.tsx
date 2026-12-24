import React, { useState } from "react";

import { Button } from "@medias/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@medias/ui/collapsible";
import { Textarea } from "@medias/ui/textarea";

import { useI18n } from "@/lib/i18n";

export function ReasonAction({
  busy,
  label,
  onConfirm,
  danger = false,
}: {
  danger?: boolean;
  busy: boolean;
  label: string;
  onConfirm: (reason: string) => void;
}) {
  const { t } = useI18n();
  const fieldId = React.useId().replaceAll(":", "");
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [showError, setShowError] = useState(false);
  const trimmed = reason.trim();

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger>
        <Button disabled={busy} type="button" variant={danger ? "danger" : "outline"}>
          {label}
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="mt-2 flex flex-col gap-2 rounded-control bg-inset p-3">
          <label className="text-sm font-medium" htmlFor={fieldId}>
            {t("Reason (required)")}
          </label>
          <Textarea
            id={fieldId}
            maxLength={500}
            onChange={(event) => {
              setReason(event.target.value);
              setShowError(false);
            }}
            value={reason}
          />
          {showError ? (
            <p className="text-xs text-red" role="alert">
              {t("Reason is required.")}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button disabled={busy} onClick={() => setOpen(false)} type="button" variant="ghost">
              {t("Cancel")}
            </Button>
            <Button
              disabled={busy}
              onClick={() => {
                if (trimmed.length === 0 || trimmed.length > 500) {
                  setShowError(true);
                  return;
                }
                onConfirm(trimmed);
                setOpen(false);
                setReason("");
              }}
              type="button"
            >
              {t("Confirm")}
            </Button>
          </div>
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

export function OperatorPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-2xl space-y-4 px-4 py-8">
      <h1 className="text-(length:--text-title) font-semibold leading-8 tracking-page-title">
        {title}
      </h1>
      {children}
    </main>
  );
}
