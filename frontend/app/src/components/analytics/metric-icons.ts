import {
  Bookmark,
  Eye,
  Heart,
  Megaphone,
  MessageCircle,
  MousePointerClick,
  Repeat2,
  Send,
  Target,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { LineSeries } from "@medias/ui/line-chart";

export const METRIC_ICONS = {
  views: Eye,
  likes: Heart,
  comments: MessageCircle,
  shares: Repeat2,
  saves: Bookmark,
  clicks: MousePointerClick,
  impressions: Megaphone,
  reach: Target,
  posts: Send,
  followers: Users,
} satisfies Record<string, LucideIcon>;

export const METRIC_STYLES = {
  views: { tone: "accent" },
  likes: { tone: "deep" },
  shares: { tone: "soft" },
  comments: { tone: "accent", dashed: true },
  impressions: { tone: "deep", dashed: true },
  reach: { tone: "soft", dashed: true },
  posts: { tone: "deep", dashed: true },
  followers: { tone: "soft", dashed: true },
} satisfies Partial<Record<keyof typeof METRIC_ICONS, Pick<LineSeries, "tone" | "dashed">>>;

export const METRIC_TONES = {
  accent: "text-accent",
  deep: "text-series-deep",
  soft: "text-series-soft",
  context: "text-ink-3",
} as const;
