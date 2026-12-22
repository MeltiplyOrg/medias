import { writeCookieConsent } from "@medias/ui/cookie-consent";
import { Button } from "@medias/ui/button";
import { SectionCard } from "@medias/ui/section-card";
import { StatusPill } from "@medias/ui/status-pill";

import { useI18n } from "@/lib/i18n";
import { useFunctionalConsent } from "@/lib/use-cookie-consent";

export function CookiePreferencesSettings(): React.ReactElement {
  const { t } = useI18n();
  const choice = useFunctionalConsent();
  const functional = choice === true;
  const rejected = choice === false;

  return (
    <SectionCard
      aria-label={t("Cookie preferences")}
      title={t("Cookie preferences")}
      description={t(
        "Optional local storage remembers your theme, language, and in-progress work only if you allow it.",
      )}
      actions={
        <span aria-live="polite">
          <StatusPill tone={functional ? "green" : "neutral"} dot={false}>
            <span className="text-ink-3">{t("Current choice")}:</span>{" "}
            <span>
              {functional ? t("Allowed") : rejected ? t("Rejected") : t("Not chosen yet")}
            </span>
          </StatusPill>
        </span>
      }
      footer={
        <>
          {!rejected && (
            <Button
              type="button"
              variant="outline"
              onClick={() => writeCookieConsent({ functional: false })}
            >
              {t("Reject optional")}
            </Button>
          )}
          {!functional && (
            <Button type="button" onClick={() => writeCookieConsent({ functional: true })}>
              {t("Allow functional")}
            </Button>
          )}
        </>
      }
    >
      <p className="text-xs leading-relaxed text-ink-3">
        {t(
          "Withdrawing consent clears saved theme, language, and local work recovery on this device.",
        )}
      </p>
    </SectionCard>
  );
}
