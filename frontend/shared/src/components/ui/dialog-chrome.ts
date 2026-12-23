export const dialogChrome = {
  backdrop: "fixed inset-0 z-50 bg-overlay/50 backdrop-blur-sm",
  surface:
    "fixed left-1/2 top-1/2 z-50 grid w-[calc(100%-2rem)] max-h-[calc(100dvh-2rem)] content-start -translate-x-1/2 -translate-y-1/2 gap-3 overflow-x-hidden overflow-y-auto overscroll-contain rounded-screen border border-line-soft bg-canvas p-3 shadow-overlay dialog-bottom-popup sm:p-4",
  header: "flex flex-col gap-1.5 px-2 pt-2 text-left",
  footer: "flex flex-col-reverse gap-2 sm:flex-row sm:justify-end",
  body: "space-y-4 rounded-card border border-line-soft bg-surface p-4 shadow-card sm:p-5",
  title: "text-base font-semibold text-ink",
  description: "text-(length:--font-size-field) leading-relaxed text-ink-2",
} as const;
