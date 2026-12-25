import type { CookieNoticeCopy } from "@medias/ui/cookie-notice";

export function localizedCookieNoticeCopy(t: (message: string) => string): CookieNoticeCopy {
  return {
    allowFunctional: t("Allow functional"),
    optionalStorageCopy: t("Optional storage remembers your theme, language, and unsaved work."),
    preferencesSaved: t("Preferences saved"),
    readCookiePolicy: t("Read our cookie policy"),
    rejectOptional: t("Reject optional"),
    yourCookieChoices: t("Your cookie choices"),
  };
}
