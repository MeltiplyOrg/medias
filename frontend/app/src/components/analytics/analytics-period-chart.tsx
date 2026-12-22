import { useState } from "react";
import { Button } from "@medias/ui/button";
import { MorphingText } from "@medias/ui/morphing-text";
import { TickColumns } from "@medias/ui/tick-columns";
import { PlatformIcon } from "@/components/primitives/platform-icon";
import { useI18n } from "@/lib/i18n";
import { platformDisplayName } from "@/lib/platforms";
import { formatAnalyticsCompact, formatAnalyticsInteger } from "./analytics-helpers";
import type { Platform } from "@/types";

export interface PeriodBucket {
  key: string;
  label: string;
  days: readonly string[];
  values: Partial<Record<Platform, number>>;
}

export function PeriodChart({
  buckets,
  platforms,
  label,
  signed = false,
  headline,
}: {
  buckets: readonly PeriodBucket[];
  platforms: readonly Platform[];
  label: string;
  signed?: boolean;
  headline?: { value: number; caption: string };
}) {
  const { t, language } = useI18n();
  const [focused, setFocused] = useState<Platform | null>(null);
  const [active, setActive] = useState<number | null>(null);
  const picked = focused !== null && platforms.includes(focused) ? focused : null;
  const bucket = active === null ? undefined : buckets[active];
  const shown = bucket ? [bucket] : buckets;
  const sumFor = (platform: Platform) =>
    shown.reduce((sum, item) => sum + (item.values[platform] ?? 0), 0);
  const overall = (item: PeriodBucket) =>
    platforms.reduce((sum, platform) => sum + (item.values[platform] ?? 0), 0);
  const prefix = (value: number) => (signed && value > 0 ? "+" : "");
  const compact = (value: number) => `${prefix(value)}${formatAnalyticsCompact(value, language)}`;
  const total = picked
    ? sumFor(picked)
    : platforms.reduce((sum, platform) => sum + sumFor(platform), 0);
  const resting = !bucket && !picked && headline;
  const value = resting ? headline.value : total;
  const caption = bucket ? bucket.label : resting ? headline.caption : t("In this range");

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="font-mono text-3xl font-semibold leading-none tabular-nums text-ink">
          <MorphingText
            value={`${bucket || picked ? prefix(value) : ""}${formatAnalyticsInteger(value, language)}`}
            locale={language}
          />
        </span>
        <span className="text-xs text-ink-3">{caption}</span>
      </p>
      <div className="flex flex-wrap gap-1">
        {platforms.map((platform) => (
          <Button
            key={platform}
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 gap-1.5 rounded-full bg-hover px-2.5 font-mono text-xs tabular-nums text-ink-2 aria-pressed:bg-accent-tint aria-pressed:text-accent-ink"
            aria-label={platformDisplayName(platform)}
            aria-pressed={picked === platform}
            onClick={() => setFocused(picked === platform ? null : platform)}
          >
            <PlatformIcon provider={platform} className="size-3.5" />
            {compact(sumFor(platform))}
          </Button>
        ))}
      </div>
      <TickColumns
        label={label}
        active={active}
        onActiveChange={setActive}
        className="min-h-32 flex-1"
        columns={buckets.map((item) => {
          const all = overall(item);
          const own = picked ? (item.values[picked] ?? 0) : all;
          return {
            key: item.key,
            label: item.label,
            strands: item.days,
            value: Math.max(0, own),
            total: Math.max(0, all),
            text: compact(own),
          };
        })}
      />
    </div>
  );
}
