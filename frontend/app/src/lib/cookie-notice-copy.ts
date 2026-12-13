import type { CookieNoticeCopy } from "@meltiply/ui/cookie-notice";

export function localizedCookieNoticeCopy(t: (message: string) => string): CookieNoticeCopy {
  return {
    allowFunctional: t("Allow functional"),
    cookiePreferences: t("Cookie preferences"),
    essentialCookiesCopy: t(
      "Essential cookies keep sign-in and security working and remember this choice.",
    ),
    functionalDescription: t(
      "Remember theme, language, and local work recovery. Without this, preferences are not remembered for later visits.",
    ),
    functionalEnabledStatus: t("Cookie preferences saved. Functional preferences are enabled."),
    functionalPreferences: t("Functional preferences"),
    managePreferences: t("Manage preferences"),
    optionalCookiesRejected: t("Optional cookies rejected"),
    optionalPurpose: t("Optional purpose"),
    optionalRejectedStatus: t("Optional cookies rejected. Sign-in and security still work."),
    optionalStorageCopy: t(
      "Optional local storage remembers your theme, language, and in-progress work only if you allow it.",
    ),
    preferencesSaved: t("Preferences saved"),
    readCookiePolicy: t("Read our cookie policy"),
    rejectOptional: t("Reject optional"),
    savePreferences: t("Save preferences"),
    yourCookieChoices: t("Your cookie choices"),
  };
}
