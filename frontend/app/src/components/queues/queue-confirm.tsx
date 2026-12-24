import { useState } from "react";
import { Ban, Trash2 } from "lucide-react";
import { toast } from "@medias/ui/toast";
import { IslandConfirm } from "@/components/layout/island-confirm";
import { useSessionScope } from "@/hooks/use-session-scope";
import { userFacingErrorMessage } from "@/lib/frontend-errors";
import { useI18n } from "@/lib/i18n";
import { useDeleteQueue, useRemovePostFromQueue } from "@/lib/queries";
import type { Post, PublishingQueue } from "@/types";

export type QueueConfirmation =
  | { kind: "delete"; queue: PublishingQueue }
  | { kind: "remove"; queue: PublishingQueue; post: Post };

function useConfirmedAction(confirmation: QueueConfirmation) {
  const { t, language } = useI18n();
  const scope = useSessionScope();
  const remove = useRemovePostFromQueue(scope);
  const retire = useDeleteQueue(scope);
  const [error, setError] = useState<string | null>(null);
  const busy = remove.isPending || retire.isPending;
  async function run(): Promise<boolean> {
    if (busy) return false;
    setError(null);
    const { queue } = confirmation;
    try {
      if (confirmation.kind === "delete")
        await retire.mutateAsync({ id: queue.id, brandProfileId: queue.brand_profile_id });
      else
        await remove.mutateAsync({
          queueId: queue.id,
          postId: confirmation.post.id,
          brandProfileId: queue.brand_profile_id,
        });
    } catch (cause) {
      setError(userFacingErrorMessage(cause, language));
      return false;
    }
    toast(confirmation.kind === "delete" ? t("Queue deleted") : t("Removed from Queue"), {
      description: queue.name,
      variant: "success",
    });
    return true;
  }
  return { busy, error, run };
}

export function QueueConfirm({
  confirmation,
  open,
  onClose,
  onDeleted,
}: {
  confirmation: QueueConfirmation;
  open: boolean;
  onClose: () => void;
  onDeleted: (queueId: string) => void;
}) {
  const { t } = useI18n();
  const { busy, error, run } = useConfirmedAction(confirmation);
  const removing = confirmation.kind === "remove";
  return (
    <IslandConfirm
      open={open}
      icon={removing ? Ban : Trash2}
      title={removing ? t("Remove from Queue?") : t("Delete Queue?")}
      description={
        removing
          ? t(
              "This cancels unclaimed pending Channel delivery and releases its slot. Post text, Assets and settings remain; other reservations do not move.",
            )
          : t(
              "Only a Queue with no unresolved Posts can be deleted. Historical membership and Platform outcomes remain unchanged.",
            )
      }
      cancelLabel={t("Cancel")}
      confirmLabel={busy ? t("Working…") : removing ? t("Remove") : t("Delete")}
      busy={busy}
      onCancel={onClose}
      onConfirm={() =>
        void run().then((done) => {
          if (!done) return;
          if (!removing) onDeleted(confirmation.queue.id);
          onClose();
        })
      }
    >
      {error && (
        <p role="alert" className="text-center text-sm">
          {error}
        </p>
      )}
    </IslandConfirm>
  );
}
