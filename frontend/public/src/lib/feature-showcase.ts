export const sharedCaption = "The city in detail. Look up, slow down.";

export const showcaseChannels = [
  { slug: "instagram", limit: 2200, caption: `${sharedCaption} #citystudies` },
  { slug: "threads", limit: 500, caption: null },
  { slug: "tiktok", limit: 4000, caption: "Look up. Slow down." },
  { slug: "youtube", limit: 5000, caption: null },
  { slug: "facebook", limit: null, caption: null },
] as const;

export type ShowcaseChannel = (typeof showcaseChannels)[number]["slug"];

export const queueDays = ["Mon", "Wed", "Fri"] as const;
const queueTimes = ["09:00", "17:00"] as const;

export const queueSlots = queueDays.flatMap((day) => queueTimes.map((time) => ({ day, time })));

export const queuedTitle = "The city in detail";

export const startingQueue: Readonly<Record<number, string>> = {
  0: "City notes",
  2: "A quiet corner",
};

export function nextOpenSlot(filled: Readonly<Record<number, string>>): number | null {
  const open = queueSlots.findIndex((_, index) => !(index in filled));
  return open === -1 ? null : open;
}
