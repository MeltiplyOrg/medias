import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import { BrandMark } from "@medias/ui/brand-mark";

import { OperatorHostGate } from "@/components/operator/operator-console";
import { useI18n } from "@/lib/i18n";

function OperatorLayout() {
  const { t } = useI18n();
  return (
    <OperatorHostGate>
      <div className="min-h-dvh bg-canvas text-foreground">
        <header className="mx-auto w-full max-w-2xl px-4 pt-6">
          <Link
            className="inline-flex items-center gap-2.5 text-lg font-semibold tracking-tight pointer-coarse:min-h-11"
            to="/operator"
            aria-label={t("Operator Console")}
          >
            <BrandMark className="size-8" />
            Medias
          </Link>
        </header>
        <Outlet />
      </div>
    </OperatorHostGate>
  );
}

export const Route = createFileRoute("/operator")({
  component: OperatorLayout,
});
