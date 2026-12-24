import { memo } from "react";
import { Button } from "@medias/ui/button";
import { Card } from "@medias/ui/card";
import { MorphingText } from "@medias/ui/morphing-text";
import { SeriesSwatch } from "@medias/ui/line-chart";
import { Sparkline } from "@medias/ui/sparkline";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@medias/ui/tooltip";
import { cn } from "@medias/ui/utils";
import { useI18n } from "@/lib/i18n";
import {
  formatAnalyticsCompact,
  formatAnalyticsInteger,
  isCompactOnPhone,
} from "./analytics-helpers";
import { METRIC_ICONS, METRIC_STYLES, METRIC_TONES } from "./metric-icons";
import type { SeriesToggles } from "./use-series-toggles";
import type { AnalyticsSummary } from "@/types";

export type Measure = "views" | "likes" | "comments" | "shares" | "posts" | "followers";

const CARDS = [
  {
    key: "views",
    measure: "views",
    label: "Views",
    definition: "Views reported for posts published in this range.",
  },
  { key: "likes", measure: "likes", label: "Likes", definition: "Likes reported for those posts." },
  {
    key: "comments",
    measure: "comments",
    label: "Comments",
    definition: "Comments reported for those posts.",
  },
  {
    key: "shares",
    measure: "shares",
    label: "Shares",
    definition: "Shares, reposts, and quotes reported for those posts.",
  },
  {
    key: "post_count",
    measure: "posts",
    label: "Published destinations",
    definition:
      "One Post can publish to multiple Channels; each published Distribution counts once.",
  },
] as const;

export interface FollowerTotals {
  current: number;
  gain: number | null;
}

interface Tile {
  measure: Measure;
  label: string;
  definition: string | null;
  value: number;
  gain: number | null;
}

function TileValue({ value, label, gain }: { value: number; label: string; gain?: boolean }) {
  const { language } = useI18n();
  const exact = `${gain && value > 0 ? "+" : ""}${formatAnalyticsInteger(value, language)}`;
  const shown = gain ? exact : value;
  const compactOnPhone = !gain && isCompactOnPhone(value);
  return (
    <dd
      className="truncate font-mono text-2xl font-semibold leading-none tabular-nums text-ink"
      title={exact}
      aria-label={`${label}: ${exact}`}
    >
      {compactOnPhone ? (
        <span className="hidden sm:inline">
          <MorphingText value={shown} locale={language} />
        </span>
      ) : (
        <MorphingText value={shown} locale={language} />
      )}
      {compactOnPhone && (
        <span className="sm:hidden">
          <MorphingText
            value={formatAnalyticsCompact(value, language)}
            locale={language}
            morphDigits={false}
            accessibleValue={exact}
          />
        </span>
      )}
    </dd>
  );
}

function MetricBadge({ measure, on }: { measure: Measure; on: boolean }) {
  const Icon = METRIC_ICONS[measure];
  return (
    <span className="grid size-6 shrink-0 place-items-center rounded-control bg-hover text-ink-2">
      <Icon
        className={cn(
          "size-3.5 transition-colors duration-300 motion-reduce:transition-none",
          on && METRIC_TONES[METRIC_STYLES[measure].tone],
        )}
        aria-hidden="true"
      />
    </span>
  );
}

function TileHeading({
  tile,
  badge,
  showGain,
}: {
  tile: Tile;
  badge: React.ReactElement;
  showGain: boolean;
}) {
  const { t, language } = useI18n();
  return (
    <dt className="pointer-events-none relative flex flex-wrap items-center gap-x-1.5 text-(length:--font-size-micro) font-medium text-ink-3">
      {tile.definition ? (
        <Tooltip toggleable>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="pointer-events-auto size-6 min-w-0 p-0 pointer-coarse:-m-2.5 pointer-coarse:size-11"
              aria-label={t("About {metric}", { metric: tile.label })}
            >
              {badge}
            </Button>
          </TooltipTrigger>
          <TooltipContent>{tile.definition}</TooltipContent>
        </Tooltip>
      ) : (
        badge
      )}
      <span className="line-clamp-2 min-w-min flex-1 leading-tight" title={tile.label}>
        {tile.label}
      </span>
      {tile.gain !== null && showGain && (
        <span
          className={cn(
            "ml-auto font-mono tabular-nums xl:hidden 2xl:inline",
            tile.gain < 0 ? "text-red" : "text-green",
          )}
        >
          {`${tile.gain >= 0 ? "+" : ""}${formatAnalyticsInteger(tile.gain, language)}`}
        </span>
      )}
    </dt>
  );
}

function MetricTile({
  tile,
  trend,
  toggles,
  period,
}: {
  tile: Tile;
  trend: readonly number[] | undefined;
  toggles: SeriesToggles<Measure> | undefined;
  period: number | undefined;
}) {
  const { t } = useI18n();
  const { measure } = tile;
  const on = !toggles?.hidden.has(measure);
  const badge = <MetricBadge measure={measure} on={Boolean(toggles) && on} />;
  return (
    <Card
      className="relative min-w-0 px-3 py-3"
      onPointerEnter={() => toggles?.onFocus(measure)}
      onPointerLeave={() => toggles?.onFocus(undefined)}
    >
      {toggles && (
        <Button
          type="button"
          variant="bare"
          className="absolute inset-0 h-auto w-full rounded-card hover:bg-hover-2/40 pointer-coarse:min-h-0"
          aria-label={t("Show {metric}", { metric: tile.label })}
          aria-pressed={on}
          onClick={() => toggles.onToggle(measure)}
          onFocus={() => toggles.onFocus(measure)}
          onBlur={() => toggles.onFocus(undefined)}
        />
      )}
      <TileHeading tile={tile} badge={badge} showGain={period === undefined} />
      <div
        className={cn(
          "pointer-events-none relative mt-2 flex items-end justify-between gap-2 transition-opacity duration-300 motion-reduce:transition-none",
          !on && "opacity-55",
        )}
      >
        <TileValue
          value={period ?? tile.value}
          label={tile.label}
          gain={measure === "followers" && period !== undefined}
        />
        <Sparkline values={trend ?? []} className="hidden 2xl:block" />
      </div>
      {toggles && (
        <span className="pointer-events-none absolute bottom-1.5 left-3">
          <SeriesSwatch {...METRIC_STYLES[measure]} on={on} />
        </span>
      )}
    </Card>
  );
}

export const MetricCards = memo(function MetricCards({
  totals,
  trends,
  followers,
  toggles,
  period,
}: {
  totals: AnalyticsSummary["totals"];
  trends?: Partial<Record<Measure, readonly number[]>>;
  followers?: FollowerTotals;
  toggles?: SeriesToggles<Measure>;
  period?: Partial<Record<Measure, number>>;
}): React.ReactElement {
  const { t } = useI18n();
  const tiles: Tile[] = CARDS.map((card) => ({
    measure: card.measure,
    label: t(card.label),
    definition: t(card.definition),
    value: totals[card.key],
    gain: null,
  }));
  if (followers) {
    tiles.push({
      measure: "followers",
      label: t("Followers"),
      definition: null,
      value: followers.current,
      gain: followers.gain,
    });
  }
  return (
    <TooltipProvider>
      <dl
        className={cn(
          "grid grid-cols-2 gap-3 @lg:grid-cols-3",
          followers ? "@4xl:grid-cols-6" : "@3xl:grid-cols-5",
        )}
      >
        {tiles.map((tile) => (
          <MetricTile
            key={tile.measure}
            tile={tile}
            trend={trends?.[tile.measure]}
            toggles={toggles}
            period={period?.[tile.measure]}
          />
        ))}
      </dl>
    </TooltipProvider>
  );
});
