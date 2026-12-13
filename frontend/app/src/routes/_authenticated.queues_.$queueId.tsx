import { createFileRoute, Link } from "@tanstack/react-router";
import { Alert } from "@meltiply/ui/alert";
import { Button } from "@meltiply/ui/button";
import { RouteErrorFallback as errorComponent } from "@/components/layout/frontend-error-boundary";
import { useI18n } from "@/lib/i18n";
import { validUuid } from "@/lib/queues-search";
import { redirectToQueueCalendar } from "@/lib/redirects";

export function QueuePathNotFound() {
  const { t } = useI18n();
  return (
    <div className="mx-auto w-full max-w-2xl p-4 sm:p-6">
      <Alert>
        <h1 className="font-medium">{t("Queue link not recognized")}</h1>
        <p className="mt-1 text-sm text-ink-2">
          {t("Queue links use the Queues page with a queue_id query parameter.")}
        </p>
        <Button asChild variant="outline" className="mt-3">
          <Link to="/queues">{t("Open Queues")}</Link>
        </Button>
      </Alert>
    </div>
  );
}

export const Route = createFileRoute("/_authenticated/queues_/$queueId")({
  beforeLoad: ({ params }) => {
    if (validUuid(params.queueId)) redirectToQueueCalendar(params.queueId);
  },
  errorComponent,
  component: QueuePathNotFound,
});
