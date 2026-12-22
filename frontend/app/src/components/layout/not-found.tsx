import { useContext, useEffect } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "@medias/ui/button";
import { StandalonePage, StandalonePanel } from "@medias/ui/standalone-page";
import { TranslationContext } from "@/lib/translation-context";

export function NotFoundPage(): React.ReactElement {
  const t = useContext(TranslationContext);
  const title = t("Page not found");

  useEffect(() => {
    document.title = `${title} — Medias`;
  }, [title]);

  useEffect(
    () => () => {
      document.title = "Medias";
    },
    [],
  );

  return (
    <StandalonePage>
      <StandalonePanel
        title={title}
        description={t("This page does not exist. Check the link or return to Posts.")}
      >
        <Button asChild size="lg" className="w-full">
          <Link to="/posts">{t("Go to Posts")}</Link>
        </Button>
      </StandalonePanel>
    </StandalonePage>
  );
}
