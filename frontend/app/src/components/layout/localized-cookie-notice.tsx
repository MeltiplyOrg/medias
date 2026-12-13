import { useMemo } from "react";
import { CookieNotice } from "@meltiply/ui/cookie-notice";

import { localizedCookieNoticeCopy } from "@/lib/cookie-notice-copy";
import { useI18n } from "@/lib/i18n";

export function LocalizedCookieNotice({ policyUrl }: { policyUrl: string }): React.ReactElement {
  const { t } = useI18n();
  const copy = useMemo(() => localizedCookieNoticeCopy(t), [t]);
  return <CookieNotice copy={copy} policyUrl={policyUrl} />;
}
