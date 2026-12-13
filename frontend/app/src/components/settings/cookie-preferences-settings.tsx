import { writeCookieConsent } from "@meltiply/ui/cookie-consent";
import { Button } from "@meltiply/ui/button";

import { useI18n } from "@/lib/i18n";
import { useFunctionalConsent } from "@/lib/use-cookie-consent";

export function CookiePreferencesSettings(): React.ReactElement {
  const { t } = useI18n();
  const choice = useFunctionalConsent();
  const functional = choice === true;
  const rejected = choice === false;

  return (
    <section
      aria-label={t("Cookie preferences")}
      className="space-y-4 rounded-control border border-line p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-(length:--font-size-ui) font-semibold">{t("Cookie preferences")}</h2>
          <p className="text-xs leading-relaxed text-ink-2">
            {t(
              "Optional local storage remembers your theme, language, and in-progress work only if you allow it.",
            )}
          </p>
        </div>
        <span
          aria-live="polite"
          className="rounded-chip bg-muted px-2 py-1 text-xs font-medium text-ink-2"
        >
          <span className="text-ink-3">{t("Current choice")}:</span>{" "}
          <span>{functional ? t("Allowed") : rejected ? t("Rejected") : t("Not chosen yet")}</span>
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        {!functional && (
          <Button type="button" onClick={() => writeCookieConsent({ functional: true })}>
            {t("Allow functional")}
          </Button>
        )}
        {!rejected && (
          <Button
            type="button"
            variant="outline"
            onClick={() => writeCookieConsent({ functional: false })}
          >
            {t("Reject optional")}
          </Button>
        )}
      </div>
      <p className="border-t border-line pt-3 text-xs leading-relaxed text-ink-3">
        {t(
          "Withdrawing consent clears saved theme, language, and local work recovery on this device.",
        )}
      </p>
    </section>
  );
}
