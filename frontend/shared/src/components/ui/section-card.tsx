import * as React from "react";
import { Card } from "@medias/ui/card";
import { cn } from "@medias/ui/utils";

export interface SectionCardProps extends Omit<React.HTMLAttributes<HTMLElement>, "title"> {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  footer?: React.ReactNode;
  tone?: "default" | "danger";
}

export function SectionCard({
  title,
  description,
  actions,
  footer,
  tone = "default",
  className,
  children,
  "aria-label": ariaLabel,
  ...props
}: SectionCardProps) {
  const headingId = React.useId();
  const content = React.Children.toArray(children);
  return (
    <section
      aria-label={ariaLabel}
      aria-labelledby={ariaLabel === undefined ? headingId : undefined}
      {...props}
    >
      <Card className={cn(tone === "danger" && "border-red/40", className)}>
        <div className="flex flex-wrap items-start justify-between gap-3 px-5 py-4">
          <div className="min-w-0 flex-1 basis-60 space-y-1">
            <h2 id={headingId} className="text-(length:--font-size-ui) font-semibold text-ink">
              {title}
            </h2>
            {description && <p className="text-xs leading-relaxed text-ink-2">{description}</p>}
          </div>
          {actions}
        </div>
        {content.length > 0 && <div className="space-y-4 px-5 pb-4">{content}</div>}
        {footer && (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line-soft px-5 py-3">
            {footer}
          </div>
        )}
      </Card>
    </section>
  );
}

export function SettingList({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("divide-y divide-line-soft", className)} {...props} />;
}

export function SettingRow({
  label,
  description,
  control,
  htmlFor,
  className,
  children,
}: {
  label: React.ReactNode;
  description?: React.ReactNode;
  control: React.ReactNode;
  htmlFor?: string;
  className?: string;
  children?: React.ReactNode;
}) {
  const Label = htmlFor === undefined ? "p" : "label";
  return (
    <div className={cn("py-3 first:pt-0 last:pb-0", className)}>
      <div className="flex min-h-11 items-center justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <Label htmlFor={htmlFor} className="block text-sm font-medium text-ink">
            {label}
          </Label>
          {description && (
            <p
              id={htmlFor === undefined ? undefined : `${htmlFor}-help`}
              className="text-xs leading-relaxed text-ink-2"
            >
              {description}
            </p>
          )}
        </div>
        {control}
      </div>
      {children}
    </div>
  );
}

export function FieldList({ className, ...props }: React.HTMLAttributes<HTMLDListElement>) {
  return <dl className={cn("m-0 divide-y divide-line-soft", className)} {...props} />;
}

export function Field({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 py-3 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)] sm:gap-4">
      <dt className="text-sm text-ink-2">{label}</dt>
      <dd className="m-0 text-sm text-ink wrap-anywhere">{children}</dd>
    </div>
  );
}
