import { Eye, Heart, MessageCircle, Repeat2, Send, Users, type LucideIcon } from "lucide-react";
import { Button } from "@medias/ui/button";
import { Card } from "@medias/ui/card";
import { MorphingText } from "@medias/ui/morphing-text";
import { Sparkline } from "@medias/ui/sparkline";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@medias/ui/tooltip";
import { cn } from "@medias/ui/utils";
import { useI18n } from "@/lib/i18n";
import {
  formatAnalyticsCompact,
  formatAnalyticsInteger,
  isCompactOnPhone,
} from "./analytics-helpers";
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

const ICONS: Record<Measure, LucideIcon> = {
  views: Eye,
  likes: Heart,
  comments: MessageCircle,
  shares: Repeat2,
  posts: Send,
  followers: Users,
};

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

function TileValue({ value, label }: { value: number; label: string }) {
  const { language } = useI18n();
  const exact = formatAnalyticsInteger(value, language);
  const compactOnPhone = isCompactOnPhone(value);
  return (
    <dd
      className="truncate font-mono text-2xl font-semibold leading-none tabular-nums text-ink"
      title={exact}
      aria-label={`${label}: ${exact}`}
    >
      {compactOnPhone ? (
        <span className="hidden sm:inline">
          <MorphingText value={value} locale={language} />
        </span>
      ) : (
        <MorphingText value={value} locale={language} />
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

export function MetricCards({
  totals,
  trends,
  followers,
  selected,
  onSelect,
}: {
  totals: AnalyticsSummary["totals"];
  trends?: Partial<Record<Measure, readonly number[]>>;
  followers?: FollowerTotals;
  selected?: Measure;
  onSelect?: (measure: Measure) => void;
}): React.ReactElement {
  const { t, language } = useI18n();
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
          "grid grid-cols-2 gap-3 sm:grid-cols-3",
          followers ? "xl:grid-cols-6" : "lg:grid-cols-5",
        )}
      >
        {tiles.map((tile) => {
          const Icon = ICONS[tile.measure];
          const badge = (
            <span
              className={cn(
                "grid size-6 shrink-0 place-items-center rounded-control bg-hover text-ink-2",
                selected === tile.measure && "bg-accent text-ink-inverse",
              )}
            >
              <Icon className="size-3.5" aria-hidden="true" />
            </span>
          );
          return (
            <Card
              key={tile.measure}
              className={cn(
                "relative min-w-0 px-3 py-3 transition-colors",
                selected === tile.measure && "border-accent bg-accent-tint",
              )}
            >
              {onSelect && (
                <Button
                  type="button"
                  variant="ghost"
                  className="absolute inset-0 h-auto w-full rounded-card hover:bg-hover-2/40 pointer-coarse:min-h-0"
                  aria-label={t("Show {metric}", { metric: tile.label })}
                  aria-pressed={selected === tile.measure}
                  onClick={() => onSelect(tile.measure)}
                />
              )}
              <dt className="pointer-events-none relative flex items-center gap-1.5 text-(length:--font-size-micro) font-medium text-ink-3">
                {tile.definition ? (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="pointer-events-auto size-6 min-w-0 p-0"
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
                <span className="line-clamp-2 min-w-0 leading-tight" title={tile.label}>
                  {tile.label}
                </span>
                {tile.gain !== null && (
                  <span className="ml-auto hidden font-mono tabular-nums text-accent-ink 2xl:inline">
                    {`${tile.gain >= 0 ? "+" : ""}${formatAnalyticsInteger(tile.gain, language)}`}
                  </span>
                )}
              </dt>
              <div className="pointer-events-none relative mt-2 flex items-end justify-between gap-2">
                <TileValue value={tile.value} label={tile.label} />
                <Sparkline values={trends?.[tile.measure] ?? []} className="hidden 2xl:block" />
              </div>
            </Card>
          );
        })}
      </dl>
    </TooltipProvider>
  );
}
