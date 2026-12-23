import { AlertCircle } from "lucide-react";
import { Alert } from "@medias/ui/alert";
import { Button } from "@medias/ui/button";
import { useI18n } from "@/lib/i18n";

interface LoadErrorProps {
  message?: string;
  onRetry?: () => void;
}

export function LoadError({ message, onRetry }: LoadErrorProps) {
  const { t } = useI18n();
  return (
    <Alert variant="destructive" className="items-center">
      <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
      <p className="flex-1">{message ?? t("An error has occurred.")}</p>
      {onRetry && (
        <Button size="sm" variant="outline" onClick={onRetry}>
          {t("Try again")}
        </Button>
      )}
    </Alert>
  );
}
