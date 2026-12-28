export interface ClipChapter {
  label: string;
  start: number;
}

export const walkthrough = {
  name: "walkthrough",
  width: 1600,
  height: 900,
  label: "A walkthrough of Medias: calendar, composer, analytics, queues and channels",
  chapters: [
    { label: "Calendar", start: 0 },
    { label: "Compose", start: 7.98 },
    { label: "Analytics", start: 21.68 },
    { label: "Queues", start: 30.66 },
    { label: "Channels", start: 36.33 },
  ],
} as const;

export const tour = [
  {
    name: "channels",
    title: "Connect your channels.",
    body: "Group each brand's accounts in a Brand Profile and see which ones need attention.",
    label: "The Channels table, then one channel's settings",
  },
  {
    name: "compose",
    title: "Write it, and see it.",
    body: "Type once. The preview shows each network's version as you go, media included.",
    label: "A post being written while its preview changes by channel",
  },
  {
    name: "calendar",
    title: "Lay out the month.",
    body: "Every post on its day. Open a busy one and its posts fan out.",
    label: "The calendar fanning out one day's posts",
  },
  {
    name: "analytics",
    title: "See what landed.",
    body: "Views, likes and the best hours to post, across every connected channel.",
    label: "The analytics charts and breakdown",
  },
] as const;

export const tourSize = { width: 1280, height: 720 } as const;
