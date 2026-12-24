import { errorMessage } from "@medias/domain";
import { useQuery } from "@tanstack/react-query";

import { Alert } from "@medias/ui/alert";
import { SectionCard, SettingList, SettingRow } from "@medias/ui/section-card";

import { useI18n } from "@/lib/i18n";
import { listOperatorAuditEntries } from "@/lib/operator-api";

export function OperatorAuditSection({
  userId,
  workspaceId,
}: {
  userId?: string;
  workspaceId?: string;
}) {
  const { t, language } = useI18n();
  const query = useQuery({
    queryFn: ({ signal }) => listOperatorAuditEntries({ limit: 20, userId, workspaceId }, signal),
    queryKey: ["operator", "audit", userId ?? "", workspaceId ?? ""],
  });

  return (
    <SectionCard aria-label={t("Audit log")} className="@container" title={t("Audit log")}>
      {query.isPending ? <p className="text-sm text-ink-3">{t("Loading audit entries…")}</p> : null}
      {query.isError ? <Alert variant="destructive">{errorMessage(query.error, "")}</Alert> : null}
      {query.data && query.data.entries.length === 0 ? (
        <p className="text-sm text-ink-3">{t("No audit entries yet.")}</p>
      ) : null}
      {query.data && query.data.entries.length > 0 ? (
        <SettingList>
          {query.data.entries.map((entry) => (
            <SettingRow
              key={entry.id}
              label={entry.action}
              description={
                <span className="wrap-anywhere">{`${entry.actor.email} — ${entry.reason}`}</span>
              }
              control={
                <time
                  className="block max-w-24 text-right text-xs text-ink-3 @sm:max-w-none"
                  dateTime={entry.created_at}
                >
                  {new Date(entry.created_at).toLocaleString(language)}
                </time>
              }
            />
          ))}
        </SettingList>
      ) : null}
    </SectionCard>
  );
}
