import { TIMEZONE_NAMES_AFRICA } from "./timezone-names-africa";
import { TIMEZONE_NAMES_AMERICA } from "./timezone-names-america";
import { TIMEZONE_NAMES_ANTARCTICA_ARCTIC } from "./timezone-names-antarctica-arctic";
import { TIMEZONE_NAMES_ASIA } from "./timezone-names-asia";
import { TIMEZONE_NAMES_ATLANTIC_INDIAN } from "./timezone-names-atlantic-indian";
import { TIMEZONE_NAMES_AUSTRALIA_PACIFIC } from "./timezone-names-australia-pacific";
import { TIMEZONE_NAMES_ETC_UTC } from "./timezone-names-etc-utc";
import { TIMEZONE_NAMES_EUROPE } from "./timezone-names-europe";

export const SUPPORTED_TIMEZONES: readonly string[] = Object.freeze(
  [
    ...TIMEZONE_NAMES_AFRICA,
    ...TIMEZONE_NAMES_AMERICA,
    ...TIMEZONE_NAMES_ANTARCTICA_ARCTIC,
    ...TIMEZONE_NAMES_ASIA,
    ...TIMEZONE_NAMES_ATLANTIC_INDIAN,
    ...TIMEZONE_NAMES_AUSTRALIA_PACIFIC,
    ...TIMEZONE_NAMES_ETC_UTC,
    ...TIMEZONE_NAMES_EUROPE,
  ].sort((left, right) => left.localeCompare(right)),
);
