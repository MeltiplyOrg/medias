import { useState } from "react";
import { WorkspaceSurface } from "@/components/layout/workspace-surface";
import { useI18n } from "@/lib/i18n";
import { ApiKeys } from "./api-keys";
import { useMediasAuth } from "./auth-provider";
import { useDepartureGuard } from "./use-departure-guard";

export function ApiKeysView(): React.ReactElement {
  const { user, workspaceId, impersonating } = useMediasAuth();
  const { t } = useI18n();
  const [guarded, setGuarded] = useState(false);
  const blocker = useDepartureGuard(guarded);
  return (
    <WorkspaceSurface title={t("API keys")} contentClassName="overflow-y-auto pb-island">
      {user && !impersonating && (
        <ApiKeys
          key={JSON.stringify([user.id, workspaceId])}
          navigationBlocked={blocker.status === "blocked"}
          onDepartureGuardChange={setGuarded}
          workspaceId={workspaceId}
        />
      )}
    </WorkspaceSurface>
  );
}
