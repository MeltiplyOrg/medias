import { useI18n } from "@/lib/i18n";

export function WorkspaceBootSkeleton(): React.ReactElement {
  const { t } = useI18n();
  return (
    <div className="ws-boot" role="status" aria-busy="true">
      <span className="sr-only">{t("Loading Medias…")}</span>
      <div className="ws-boot-rail" />
      <div className="ws-boot-main">
        <div className="ws-boot-topbar" />
      </div>
    </div>
  );
}
