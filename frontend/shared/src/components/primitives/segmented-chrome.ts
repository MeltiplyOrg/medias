export const SEGMENTED_TRACK =
  "relative inline-flex min-h-7 shrink-0 items-center justify-start gap-0.5 rounded-control bg-hover-2 p-0.5";

export const SEGMENTED_INDICATOR = "inset-y-0.5 border-transparent bg-surface shadow-btn";

export const SEGMENTED_ITEM =
  "relative z-10 inline-flex h-6 items-center justify-center gap-1 whitespace-nowrap rounded-control px-2.5 text-xs font-medium text-ink-2 outline-none transition-colors pointer-coarse:min-h-11 hover:text-ink focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-45 data-disabled:pointer-events-none data-disabled:opacity-45 data-disabled:hover:text-ink-2";

export const SEGMENTED_SELECTED = "text-ink";

export const SEGMENTED_ISLAND = {
  track: "rounded-full bg-transparent p-0",
  indicator: "inset-y-0 rounded-full bg-island-ink",
  item: "h-7 min-w-11 rounded-full px-3 font-semibold text-island-ink/65 hover:text-island-ink focus-visible:ring-offset-island pointer-coarse:min-h-9",
  selected: "text-island hover:text-island",
};
