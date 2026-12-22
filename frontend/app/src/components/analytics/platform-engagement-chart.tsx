import { useState } from "react";
import { Button } from "@medias/ui/button";
import { MorphingText } from "@medias/ui/morphing-text";
import { TickBar } from "@medias/ui/tick-gauge";
import { PlatformIcon } from "@/components/primitives/platform-icon";
import { platformDisplayName } from "@/lib/platforms";
import { useI18n } from "@/lib/i18n";
import { analyticsMetricLabel } from "./analytics-toolbar";
import { formatAnalyticsInteger } from "./analytics-helpers";
import type { PlatformMetrics } from "@/types";

const ENGAGEMENT_METRICS = ["likes", "comments", "shares"] as const;

type EngagementMetric = (typeof ENGAGEMENT_METRICS)[number];

const SHADES = { likes: "strong", comments: "medium", shares: "soft" } as const;
const SWATCHES = { likes: "bg-accent", comments: "bg-accent/60", shares: "bg-accent/30" } as const;

interface PlatformEngagementChartProps {
  rows: readonly PlatformMetrics[];
  rangeLabel: string;
  unsupportedPlatforms: readonly PlatformMetrics["platform"][];
}

export function comparablePlatformRows(
  rows: readonly PlatformMetrics[],
  unsupportedPlatforms: readonly PlatformMetrics["platform"][],
): PlatformMetrics[] {
  return rows.filter(
    (row) => !unsupportedPlatforms.includes(row.platform) && row.last_synced_at !== null,
  );
}

export function PlatformEngagementChart({
  rows,
  rangeLabel,
  unsupportedPlatforms,
}: PlatformEngagementChartProps): React.ReactElement {
  const { t, language } = useI18n();
  const [focused, setFocused] = useState<EngagementMetric | null>(null);
  const supportedRows = rows.filter((row) => !unsupportedPlatforms.includes(row.platform));
  const chartRows = comparablePlatformRows(rows, unsupportedPlatforms);
  const awaiting = supportedRows.filter((row) => row.last_synced_at === null);
  const data = chartRows
    .map((row) => ({
      comments: row.comments,
      destinations: row.post_count,
      label: platformDisplayName(row.platform),
      likes: row.likes,
      platform: row.platform,
      shares: row.shares,
      total: row.likes + row.comments + row.shares,
      views: row.views,
    }))
    .sort((left, right) => right.total - left.total || left.label.localeCompare(right.label));
  if (data.length === 0) {
    return (
      <div className="flex min-h-56 flex-col items-center justify-center gap-2 px-4 text-center">
        <p className="text-sm text-ink-2">{t("No platform metrics recorded in this range yet.")}</p>
        {awaiting.length > 0 && (
          <p className="text-xs text-ink-3">
            {t("Awaiting first sync: {platforms}", {
              platforms: awaiting.map((row) => platformDisplayName(row.platform)).join(", "),
            })}
          </p>
        )}
      </div>
    );
  }

  const shown: readonly EngagementMetric[] = focused ? [focused] : ENGAGEMENT_METRICS;
  const amount = (row: (typeof data)[number]) =>
    shown.reduce((sum, metric) => sum + row[metric], 0);
  const peak = Math.max(1, ...data.map(amount));

  return (
    <div className="flex flex-1 flex-col gap-3">
      <div className="flex flex-wrap gap-1">
        {ENGAGEMENT_METRICS.map((metric) => {
          return (
            <Button
              key={metric}
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 gap-1.5 rounded-full bg-hover px-2.5 text-xs text-ink-2 aria-pressed:bg-accent-tint"
              aria-pressed={focused === metric}
              onClick={() => setFocused(focused === metric ? null : metric)}
            >
              <span aria-hidden="true" className={`size-2 rounded-xs ${SWATCHES[metric]}`} />
              {analyticsMetricLabel(metric, t)}
              <span className="font-mono tabular-nums">
                {formatAnalyticsInteger(
                  data.reduce((sum, row) => sum + row[metric], 0),
                  language,
                )}
              </span>
            </Button>
          );
        })}
      </div>
      <div
        role="img"
        aria-label={t("Likes, comments, and shares by platform for {range}", { range: rangeLabel })}
        className="flex flex-1 flex-col justify-around gap-2"
      >
        {data.map((row) => (
          <div key={row.platform} className="flex items-center gap-2.5">
            <span className="flex w-24 shrink-0 items-center gap-2 text-xs text-ink-2">
              <PlatformIcon provider={row.platform} className="size-4 shrink-0" />
              <span className="truncate">{row.label}</span>
            </span>
            <TickBar
              ticks={32}
              className="h-4"
              segments={shown.map((metric) => ({
                value: row[metric] / peak,
                shade: SHADES[metric],
              }))}
            />
            <span className="w-14 shrink-0 text-right font-mono text-xs tabular-nums text-ink">
              <MorphingText value={amount(row)} locale={language} />
            </span>
          </div>
        ))}
      </div>
      <div className="sr-only">
        <table>
          <caption>{t("Engagement by platform")}</caption>
          <thead>
            <tr>
              <th scope="col">{t("Platform")}</th>
              {ENGAGEMENT_METRICS.map((metric) => (
                <th key={metric} scope="col">
                  {analyticsMetricLabel(metric, t)}
                </th>
              ))}
              <th scope="col">{t("Total engagement")}</th>
              <th scope="col">{t("Published destinations")}</th>
              <th scope="col">{t("Views")}</th>
            </tr>
          </thead>
          <tbody>
            {data.map((row) => (
              <tr key={row.platform}>
                <th scope="row">{row.label}</th>
                {ENGAGEMENT_METRICS.map((metric) => (
                  <td key={metric}>{formatAnalyticsInteger(row[metric], language)}</td>
                ))}
                <td>{formatAnalyticsInteger(row.total, language)}</td>
                <td>{formatAnalyticsInteger(row.destinations, language)}</td>
                <td>{formatAnalyticsInteger(row.views, language)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {awaiting.length > 0 && (
        <p className="text-xs text-ink-3">
          {t("Awaiting first sync: {platforms}", {
            platforms: awaiting.map((row) => platformDisplayName(row.platform)).join(", "),
          })}
        </p>
      )}
    </div>
  );
}
