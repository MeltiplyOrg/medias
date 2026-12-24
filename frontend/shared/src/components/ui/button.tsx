import * as React from "react";
import { renderElement } from "@ui-sdk/react/primitive";
import { Loader2 } from "lucide-react";
import { cn } from "@medias/ui/utils";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  asChild?: boolean;
  loading?: boolean;
  variant?:
    | "default"
    | "destructive"
    | "danger"
    | "outline"
    | "secondary"
    | "ghost"
    | "link"
    | "bare"
    | "island"
    | "island-tint"
    | "island-solid";
  size?: "default" | "sm" | "lg" | "icon";
}

const variantStyles: Record<NonNullable<ButtonProps["variant"]>, string> = {
  default: "rounded-full bg-ink text-ink-inverse shadow-btn hover:bg-ink/85 active:bg-ink/75",
  destructive:
    "rounded-full bg-destructive text-destructive-foreground shadow-btn hover:bg-destructive/90 active:bg-destructive/80",
  danger: "rounded-full bg-red-tint text-red hover:bg-red/18 hover:text-red active:bg-red/24",
  outline:
    "rounded-full border border-line-strong bg-surface text-ink shadow-btn hover:bg-hover active:bg-hover-2",
  secondary:
    "rounded-full bg-secondary text-secondary-foreground hover:bg-hover-2 active:bg-hover-2",
  ghost: "text-ink-2 hover:bg-hover hover:text-ink active:bg-hover-2",
  link: "text-accent-ink underline-offset-4 hover:underline active:scale-none",
  bare: "text-ink active:scale-none",
  island:
    "rounded-full text-island-ink hover:bg-island-ink/14 hover:text-island-ink focus-visible:ring-offset-island active:bg-island-ink/22",
  "island-tint":
    "rounded-full bg-island-ink/14 text-island-ink hover:bg-island-ink/22 hover:text-island-ink focus-visible:ring-offset-island active:bg-island-ink/22",
  "island-solid":
    "rounded-full bg-island-ink text-island hover:bg-island-ink hover:text-island focus-visible:ring-offset-island active:bg-island-ink",
};

const sizeStyles: Record<NonNullable<ButtonProps["size"]>, string> = {
  default: "h-(--control-height) px-3 text-(length:--font-size-control)",
  sm: "h-(--control-height-sm) px-2.5 text-xs",
  lg: "h-9 px-4 text-(length:--font-size-ui)",
  icon: "size-(--control-height) pointer-coarse:min-w-11",
};

export function buttonVariants(options?: {
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
  className?: string;
}): string {
  return cn(
    "inline-flex touch-manipulation items-center justify-center gap-1.5 whitespace-nowrap rounded-control font-medium transition-[color,background-color,border-color,scale] duration-150 active:scale-97 motion-reduce:active:scale-none pointer-coarse:min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 [&_svg]:shrink-0",
    variantStyles[options?.variant ?? "default"],
    sizeStyles[options?.size ?? "default"],
    options?.className,
  );
}

function blockDisabledClick(event: React.MouseEvent<HTMLElement>) {
  event.preventDefault();
  event.stopPropagation();
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant,
      size = "default",
      asChild = false,
      loading = false,
      disabled,
      children,
      onClick,
      ...props
    },
    ref,
  ) => {
    const isDisabled = Boolean(disabled || loading);
    const mergedClassName = buttonVariants({ variant, size, className });

    if (asChild) {
      if (!React.isValidElement<React.HTMLAttributes<HTMLElement>>(children)) {
        return null;
      }
      const slotProps = {
        ...props,
        className: mergedClassName,
        ref,
        "aria-busy": loading || undefined,
        "aria-disabled": isDisabled ? true : undefined,
        onClick: isDisabled ? undefined : onClick,
      };
      const target = isDisabled
        ? React.cloneElement(children, { onClick: blockDisabledClick })
        : children;
      return renderElement("button", slotProps, target);
    }

    return (
      <button
        className={mergedClassName}
        ref={ref}
        aria-busy={loading || undefined}
        disabled={isDisabled}
        onClick={onClick}
        {...props}
      >
        {loading ? (
          <>
            <Loader2 className="animate-spin" aria-hidden="true" />
            {children}
          </>
        ) : (
          children
        )}
      </button>
    );
  },
);
Button.displayName = "Button";
