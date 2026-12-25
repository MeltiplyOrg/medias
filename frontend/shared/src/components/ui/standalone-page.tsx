import * as React from "react";
import { BrandMark } from "@medias/ui/brand-mark";
import { cn } from "@medias/ui/utils";

export interface StandalonePageProps extends React.HTMLAttributes<HTMLElement> {
  stage?: React.ReactNode;
}

const COLUMN = "flex min-w-0 flex-col items-center justify-center px-6 py-8 sm:px-10 sm:py-12";

export function StandalonePage({ className, stage, children, ...props }: StandalonePageProps) {
  if (!stage)
    return (
      <main className={cn(COLUMN, "min-h-dvh bg-surface text-ink", className)} {...props}>
        {children}
      </main>
    );
  return (
    <main
      className={cn(
        "grid min-h-dvh grid-rows-[auto_1fr] bg-surface text-ink lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:grid-rows-1",
        className,
      )}
      {...props}
    >
      <div className={cn(COLUMN, "justify-start lg:justify-center")}>{children}</div>
      <div
        aria-hidden="true"
        inert
        className="order-first h-60 p-3 pb-0 sm:h-72 lg:sticky lg:top-0 lg:order-none lg:h-dvh lg:pb-3 lg:pl-0"
      >
        <div className="relative size-full overflow-hidden rounded-window border border-line-soft bg-canvas select-none">
          {stage}
        </div>
      </div>
    </main>
  );
}

const PANEL_WIDTHS = { sm: "max-w-sm", md: "max-w-md", lg: "max-w-lg", xl: "max-w-4xl" } as const;

export function StandaloneHeading({
  eyebrow,
  title,
  description,
  headingId,
  titleRef,
}: Pick<StandalonePanelProps, "eyebrow" | "title" | "description" | "titleRef"> & {
  headingId?: string;
}) {
  return (
    <div className="space-y-2">
      {eyebrow}
      <h1
        id={headingId}
        ref={titleRef}
        tabIndex={-1}
        className="text-2xl font-semibold leading-tight tracking-page-title text-balance outline-none sm:text-3xl"
      >
        {title}
      </h1>
      {description && <p className="text-sm leading-relaxed text-ink-2">{description}</p>}
    </div>
  );
}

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
        "w-full animate-in space-y-7 animation-duration-500 fade-in slide-in-from-bottom-3 motion-reduce:animate-none",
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
        <StandaloneHeading
          eyebrow={eyebrow}
          title={title}
          description={description}
          headingId={headingId}
          titleRef={titleRef}
        />
      )}
      {children}
    </section>
  );
}
