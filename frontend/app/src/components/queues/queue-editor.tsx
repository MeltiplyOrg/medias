import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Alert } from "@medias/ui/alert";
import { Button } from "@medias/ui/button";
import {
  CenterDialog,
  CenterDialogBody,
  CenterDialogContent,
  CenterDialogDescription,
  CenterDialogFooter,
  CenterDialogHeader,
  CenterDialogTitle,
} from "@medias/ui/center-dialog";
import { Input } from "@medias/ui/input";
import { MorphingText } from "@medias/ui/morphing-text";
import { QueueTimezonePicker } from "@/components/posts/queue-timezone-picker";
import { CodepointCount, InputError } from "@/components/workspace/codepoint-input";
import { useI18n } from "@/lib/i18n";
import type { PublishingQueue } from "@/types";
import { QueueWeekEditor } from "./queue-week-editor";
import { useQueueForm } from "./use-queue-form";

type QueueForm = ReturnType<typeof useQueueForm>;

function QueueFields({
  form,
  onTimezonePanel,
}: {
  form: QueueForm;
  onTimezonePanel: (open: boolean) => void;
}) {
  const { t } = useI18n();
  return (
    <fieldset disabled={form.busy} className="space-y-4">
      <div className="grid gap-1.5 text-sm">
        <div className="flex items-center justify-between gap-3">
          <label htmlFor="queue-name">{t("Queue name")}</label>
          <CodepointCount id="queue-name-count" value={form.name} limit={100} />
        </div>
        <Input
          id="queue-name"
          value={form.name}
          onChange={(event) => form.setName(event.target.value)}
          required
          aria-describedby="queue-name-count queue-name-error"
          aria-invalid={form.nameError !== null}
        />
        <InputError id="queue-name-error" message={form.nameError} />
      </div>
      <QueueTimezonePicker
        value={form.timezone}
        onChange={form.setTimezone}
        onOpenChange={onTimezonePanel}
        disabled={form.busy}
      />
      <QueueWeekEditor
        slots={form.slots}
        onSlotsChange={form.setSlots}
        selectedKey={form.selectedKey}
        onSelect={form.select}
        onEditingChange={form.setTimeEditing}
        disabled={form.busy}
      />
      <p className="text-xs text-ink-3">
        {t("Nonexistent DST slots are skipped; repeated times use the later occurrence.")}
      </p>
    </fieldset>
  );
}

export function QueueEditor({
  queue,
  brandProfileId,
  onSaved,
  onDelete,
  open,
  onOpenChange,
}: {
  queue: PublishingQueue | null;
  brandProfileId: string;
  onSaved: () => void;
  onDelete?: (queue: PublishingQueue) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t, language } = useI18n();
  const form = useQueueForm(queue, brandProfileId, onSaved);
  const [timezonePanelOpen, setTimezonePanelOpen] = useState(false);
  const { busy, error } = form;
  return (
    <CenterDialog
      open={open}
      onOpenChange={(next) => {
        if (!busy) onOpenChange(next);
      }}
    >
      <CenterDialogContent
        closeLabel={t("Close")}
        onEscapeKeyDown={(event) => {
          if (busy || timezonePanelOpen) event.preventDefault();
        }}
        onInteractOutside={(event) => {
          if (busy) event.preventDefault();
        }}
      >
        <CenterDialogHeader>
          <CenterDialogTitle>{queue ? t("Edit Queue") : t("Create Queue")}</CenterDialogTitle>
          <CenterDialogDescription>
            {queue
              ? t("Editing this plan does not move existing reservations.")
              : t("Recurring slots assign times automatically.")}
          </CenterDialogDescription>
        </CenterDialogHeader>
        <form onSubmit={(event) => void form.submit(event)} className="space-y-4">
          <CenterDialogBody>
            <QueueFields form={form} onTimezonePanel={setTimezonePanelOpen} />
          </CenterDialogBody>
          {error && (
            <Alert variant="destructive" role="alert">
              {error}
            </Alert>
          )}
          <CenterDialogFooter>
            {queue && onDelete && (
              <Button
                type="button"
                variant="ghost"
                className="mr-auto gap-1.5 text-red hover:text-red"
                disabled={busy}
                onClick={() => onDelete(queue)}
              >
                <Trash2 className="size-3.5" aria-hidden="true" />
                {t("Delete Queue")}
              </Button>
            )}
            <Button type="submit" disabled={form.saveBlocked}>
              <MorphingText
                value={busy ? t("Saving…") : t("Save Queue")}
                locale={language}
                morphDigits={false}
              />
            </Button>
          </CenterDialogFooter>
        </form>
      </CenterDialogContent>
    </CenterDialog>
  );
}
