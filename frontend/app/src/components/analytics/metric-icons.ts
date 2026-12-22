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
