import { useContext, useEffect } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "@meltiply/ui/button";
import { TranslationContext } from "@/lib/translation-context";

export function NotFoundPage(): React.ReactElement {
  const t = useContext(TranslationContext);
  const title = t("Page not found");

  useEffect(() => {
    document.title = `${title} — Meltiply`;
  }, [title]);

  useEffect(
    () => () => {
      document.title = "Meltiply";
    },
    [],
  );

  return (
    <main className="flex min-h-dvh items-center justify-center bg-surface px-6 py-12 text-ink">
      <section
        aria-labelledby="not-found-heading"
        className="w-full max-w-lg rounded-card border border-line bg-surface p-8 shadow-card sm:p-10"
      >
        <h1
          id="not-found-heading"
          className="text-(length:--text-title) font-semibold leading-8 tracking-page-title"
        >
          {title}
        </h1>
        <p className="mt-3 text-(length:--font-size-ui) text-ink-2">
          {t("This page does not exist. Check the link or return to Posts.")}
        </p>
        <div className="mt-7">
          <Button asChild size="lg">
            <Link to="/posts">{t("Go to Posts")}</Link>
          </Button>
        </div>
      </section>
    </main>
  );
}
