import * as React from "react";
import { BrandMark } from "@medias/ui/brand-mark";
import { cn } from "@medias/ui/utils";

export function StandalonePage({ className, ...props }: React.HTMLAttributes<HTMLElement>) {
  return (
    <main
      className={cn(
        "flex min-h-dvh flex-col items-center justify-center bg-canvas px-4 py-8 text-ink sm:px-8 sm:py-12",
        className,
      )}
      {...props}
    />
  );
}

const PANEL_WIDTHS = { sm: "max-w-md", md: "max-w-xl", lg: "max-w-2xl", xl: "max-w-4xl" } as const;

export interface StandalonePanelProps extends Omit<React.HTMLAttributes<HTMLElement>, "title"> {
  title?: React.ReactNode;
  titleRef?: React.Ref<HTMLHeadingElement>;
  eyebrow?: React.ReactNode;
  description?: React.ReactNode;
  brand?: boolean;
  size?: keyof typeof PANEL_WIDTHS;
}

export function StandalonePanel({
  title,
  titleRef,
  eyebrow,
  description,
  brand = true,
  size = "sm",
  className,
  children,
  ...props
}: StandalonePanelProps) {
  const headingId = React.useId();
  const titled = Boolean(title);
  return (
    <section
      aria-labelledby={titled ? headingId : undefined}
      className={cn(
        "w-full animate-in space-y-6 rounded-window border border-line-soft bg-surface p-6 shadow-card animation-duration-500 fade-in slide-in-from-bottom-2 motion-reduce:animate-none sm:p-8",
        PANEL_WIDTHS[size],
        className,
      )}
      {...props}
    >
      {brand && (
        <div className="flex items-center gap-3 text-lg font-semibold tracking-tight">
          <BrandMark className="size-8" />
          Medias
        </div>
      )}
      {titled && (
        <div className="space-y-2">
          {eyebrow}
          <h1
            id={headingId}
            ref={titleRef}
            tabIndex={-1}
            className="text-(length:--text-title) font-semibold leading-8 tracking-page-title text-balance"
          >
            {title}
          </h1>
          {description && <p className="text-sm leading-relaxed text-ink-2">{description}</p>}
        </div>
      )}
      {children}
    </section>
  );
}
