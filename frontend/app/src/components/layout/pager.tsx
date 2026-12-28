import { useCallback, useContext, useLayoutEffect, useState, type ReactNode } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, type LucideIcon } from "lucide-react";
import { Button } from "@medias/ui/button";
import { useI18n } from "@/lib/i18n";
import { IslandContext } from "./island-context";
import { IslandPortal } from "./island-portal";

function useListEnd() {
  const [node, setNode] = useState<HTMLElement | null>(null);
  const [reached, setReached] = useState(typeof IntersectionObserver === "undefined");
  const [held, setHeld] = useState(false);
  useLayoutEffect(() => {
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) =>
      setReached(entries.at(-1)?.isIntersecting ?? false),
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [node]);
  const hold = useCallback((target: EventTarget & Element) => {
    setHeld(target.matches(":focus-visible"));
  }, []);
  const release = useCallback(() => setHeld(false), []);
  return { watch: setNode, shown: reached || held, focus: { hold, release } };
}

function SideButton({
  icon: Icon,
  label,
  disabled,
  onClick,
  focus,
}: {
  icon: LucideIcon;
  label: string;
  disabled: boolean;
  onClick: () => void;
  focus: ReturnType<typeof useListEnd>["focus"];
}) {
  return (
    <Button
      type="button"
      variant="island"
      size="icon"
      className="size-7 pointer-coarse:size-11"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      onFocus={(event) => focus.hold(event.currentTarget)}
      onBlur={focus.release}
    >
      <Icon className="size-4" aria-hidden="true" />
    </Button>
  );
}

function IslandSides({ before, after }: { before?: ReactNode; after: ReactNode }) {
  const island = useContext(IslandContext);
  const claim = island?.claim;
  useLayoutEffect(() => claim?.("pager"), [claim]);
  if (!island)
    return (
      <div className="flex justify-center gap-2 py-2">
        {before}
        {after}
      </div>
    );
  return (
    <>
      {before && (
        <IslandPortal slot={island.slots.before}>
          <div className="py-1 pl-1.5">{before}</div>
        </IslandPortal>
      )}
      <IslandPortal slot={island.slots.after}>
        <div className="py-1 pr-1.5">{after}</div>
      </IslandPortal>
    </>
  );
}

export function Pager({
  label,
  page,
  hasPrevious,
  hasNext,
  busy,
  loading,
  onPrevious,
  onNext,
}: {
  label: string;
  page: number;
  hasPrevious: boolean;
  hasNext: boolean;
  busy: boolean;
  loading?: boolean;
  onPrevious: () => void;
  onNext: () => void;
}) {
  const { t } = useI18n();
  const { watch, shown, focus } = useListEnd();
  return (
    <nav aria-label={label}>
      <div ref={watch} className="h-px" />
      <span className="sr-only" aria-live="polite">
        {t("Page {page}", { page })}
      </span>
      {shown && (
        <IslandSides
          before={
            <SideButton
              icon={ChevronLeft}
              label={t("Previous page")}
              disabled={!hasPrevious || busy}
              onClick={onPrevious}
              focus={focus}
            />
          }
          after={
            <SideButton
              icon={ChevronRight}
              label={loading ? t("Loading…") : t("Next page")}
              disabled={!hasNext || busy}
              onClick={onNext}
              focus={focus}
            />
          }
        />
      )}
    </nav>
  );
}

export function LoadMore({ loading, onLoadMore }: { loading: boolean; onLoadMore: () => void }) {
  const { t } = useI18n();
  const { watch, shown, focus } = useListEnd();
  return (
    <>
      <div ref={watch} className="h-px w-full" />
      {shown && (
        <IslandSides
          after={
            <SideButton
              icon={ChevronDown}
              label={loading ? t("Loading…") : t("Load more")}
              disabled={loading}
              onClick={onLoadMore}
              focus={focus}
            />
          }
        />
      )}
    </>
  );
}
