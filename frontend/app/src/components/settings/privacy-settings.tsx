import { CookiePreferencesSettings } from "@/components/settings/cookie-preferences-settings";
import { ReportingSettings } from "@/components/settings/reporting-settings";

export function PrivacySettings(): React.ReactElement {
  return (
    <div className="space-y-4">
      <CookiePreferencesSettings />
      <ReportingSettings />
    </div>
  );
}
