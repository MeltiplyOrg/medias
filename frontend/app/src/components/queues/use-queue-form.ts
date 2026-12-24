import { useState, type FormEvent } from "react";
import { canonicalizeTimeZone } from "@medias/domain";
import { toast } from "@medias/ui/toast";
import { singleLineInputError } from "@/components/workspace/codepoint-input";
import { useSessionScope } from "@/hooks/use-session-scope";
import { queueValidationErrorMessage } from "@/lib/frontend-errors";
import { useI18n } from "@/lib/i18n";
import { useCreateQueue, useUpdateQueue } from "@/lib/queries";
import type { PublishingQueue } from "@/types";
import { initialSlots, type SlotDraft } from "./queue-slot-draft";

export function useQueueForm(
  queue: PublishingQueue | null,
  brandProfileId: string,
  onSaved: () => void,
) {
  const { t, language } = useI18n();
  const scope = useSessionScope();
  const create = useCreateQueue(scope);
  const update = useUpdateQueue(scope);
  const [name, setName] = useState(queue?.name ?? "");
  const [timezone, setTimezone] = useState(
    () => queue?.timezone ?? canonicalizeTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone),
  );
  const [slots, setSlots] = useState(() => initialSlots(queue));
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [timeEditing, setTimeEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameError = singleLineInputError(name, 100, t, { rejectDirectionalControls: true });
  const busy = create.isPending || update.isPending;

  function select(key: string | null) {
    setSelectedKey(key);
    setTimeEditing(false);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (nameError) {
      setError(nameError);
      return;
    }
    if (timeEditing) return;
    const input = {
      brand_profile_id: brandProfileId,
      name: name.trim(),
      timezone,
      slots: slots.map(({ weekday, time }: SlotDraft) => ({ weekday, time })),
    };
    try {
      if (queue) await update.mutateAsync({ id: queue.id, input });
      else await create.mutateAsync(input);
      toast(queue ? t("Save Queue") : t("Create Queue"), {
        description: name.trim(),
        variant: "success",
      });
      onSaved();
    } catch (cause) {
      setError(queueValidationErrorMessage(cause, language));
    }
  }

  return {
    name,
    setName,
    nameError,
    timezone,
    setTimezone,
    slots,
    setSlots,
    selectedKey,
    select,
    setTimeEditing,
    error,
    busy,
    saveBlocked: busy || !name.trim() || nameError !== null || timeEditing,
    submit,
  };
}
