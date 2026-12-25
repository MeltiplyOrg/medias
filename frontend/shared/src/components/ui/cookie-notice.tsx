import { Cookie } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  readCookieConsent,
  subscribeCookieConsent,
  writeCookieConsent,
} from "../../../cookie-consent";
import { englishCookieNoticeCopy, type CookieNoticeCopy } from "../../../cookie-notice-copy";
import "../../../cookie-notice.css";

export type { CookieNoticeCopy } from "../../../cookie-notice-copy";

const leaveDurationMs = 1000;

function hasChosen(): boolean {
  return readCookieConsent() !== null;
}

function unknownOnServer(): boolean {
  return false;
}

export function CookieNotice({
  copy = englishCookieNoticeCopy,
  policyUrl = "https://meltiply.com/medias/docs/cookies",
}: {
  copy?: CookieNoticeCopy;
  policyUrl?: string;
}) {
  const chosen = useSyncExternalStore(subscribeCookieConsent, hasChosen, unknownOnServer);
  const [leaving, setLeaving] = useState(false);
  const viewportRef = useRef<HTMLElement>(null);
  const prompting = !chosen;

  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(() => setLeaving(false), leaveDurationMs);
    return () => window.clearTimeout(timer);
  }, [leaving]);

  useLayoutEffect(() => {
    const element = viewportRef.current;
    if (!prompting || !element) return;
    const root = document.documentElement;
    const publishHeight = () => {
      root.style.setProperty("--cookie-notice-height", `${element.offsetHeight + 12}px`);
    };
    publishHeight();
    if (typeof ResizeObserver === "undefined") {
      return () => root.style.removeProperty("--cookie-notice-height");
    }
    const observer = new ResizeObserver(publishHeight);
    observer.observe(element);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--cookie-notice-height");
    };
  }, [prompting]);

  const choose = (functional: boolean) => {
    setLeaving(true);
    writeCookieConsent({ functional });
  };

  return (
    <div data-cookie-controls>
      {(prompting || leaving) && (
        <section
          ref={viewportRef}
          data-cookie-viewport
          data-cookie-first-visit={leaving ? undefined : ""}
          data-leaving={leaving ? "" : undefined}
          aria-label={copy.yourCookieChoices}
        >
          <div data-cookie-card>
            <span data-cookie-icon>
              <Cookie size={22} aria-hidden="true" />
            </span>
            <div data-cookie-content>
              <div data-cookie-title>{copy.yourCookieChoices}</div>
              <p data-cookie-copy>
                {copy.optionalStorageCopy}{" "}
                <a data-cookie-policy-link href={policyUrl}>
                  {copy.readCookiePolicy}
                </a>
              </p>
              <div data-cookie-actions>
                <button type="button" data-cookie-btn="secondary" onClick={() => choose(false)}>
                  {copy.rejectOptional}
                </button>
                <button type="button" data-cookie-btn="primary" onClick={() => choose(true)}>
                  {copy.allowFunctional}
                </button>
              </div>
            </div>
          </div>
        </section>
      )}
      {leaving && (
        <span role="status" data-cookie-announcement>
          {copy.preferencesSaved}
        </span>
      )}
    </div>
  );
}
