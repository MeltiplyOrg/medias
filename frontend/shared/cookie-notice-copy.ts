export interface CookieNoticeCopy {
  allowFunctional: string;
  cookiePreferences: string;
  essentialCookiesCopy: string;
  functionalDescription: string;
  functionalEnabledStatus: string;
  functionalPreferences: string;
  managePreferences: string;
  optionalCookiesRejected: string;
  optionalPurpose: string;
  optionalRejectedStatus: string;
  optionalStorageCopy: string;
  preferencesSaved: string;
  readCookiePolicy: string;
  rejectOptional: string;
  savePreferences: string;
  yourCookieChoices: string;
}

export const englishCookieNoticeCopy: CookieNoticeCopy = {
  allowFunctional: "Allow functional",
  cookiePreferences: "Cookie preferences",
  essentialCookiesCopy:
    "Essential cookies keep sign-in and security working and remember this choice.",
  functionalDescription:
    "Remember theme, language, and local work recovery. Without this, preferences are not remembered for later visits.",
  functionalEnabledStatus: "Cookie preferences saved. Functional preferences are enabled.",
  functionalPreferences: "Functional preferences",
  managePreferences: "Manage preferences",
  optionalCookiesRejected: "Optional cookies rejected",
  optionalPurpose: "Optional purpose",
  optionalRejectedStatus: "Optional cookies rejected. Sign-in and security still work.",
  optionalStorageCopy:
    "Optional local storage remembers your theme, language, and in-progress work only if you allow it.",
  preferencesSaved: "Preferences saved",
  readCookiePolicy: "Read our cookie policy",
  rejectOptional: "Reject optional",
  savePreferences: "Save preferences",
  yourCookieChoices: "Your cookie choices",
};
