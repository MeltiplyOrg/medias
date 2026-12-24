import * as React from "react";
import {
  Dialog as DialogRoot,
  DialogBackdrop as DialogBackdropPrimitive,
  DialogClose as DialogClosePrimitive,
  DialogContent as DialogContentPrimitive,
  DialogDescription as DialogDescriptionPrimitive,
  DialogTitle as DialogTitlePrimitive,
  DialogTrigger as DialogTriggerPrimitive,
} from "@ui-sdk/react/dialog";
import { X } from "lucide-react";
import { cn } from "@medias/ui/utils";
import { renderOpenDiv } from "../primitives/state-render";
import { useForwardedRef } from "../primitives/use-forwarded-ref";
import { useCenterDialogMorph } from "./center-dialog-motion";
import { useDialogOrigin } from "./dialog-origin";
import { useDialogOpenerFocus, type DialogAutoFocusEventHandler } from "./dialog-opener-focus";
import { Button } from "./button";
import { dialogChrome } from "./dialog-chrome";
import { vetoesDismiss, type DialogDismissHandlers } from "./dialog-dismiss";

const CenterDialogDismissContext =
  React.createContext<React.MutableRefObject<DialogDismissHandlers> | null>(null);

type DialogRootProps = React.ComponentPropsWithoutRef<typeof DialogRoot>;

export type CenterDialogChangeDetails = Parameters<NonNullable<DialogRootProps["onOpenChange"]>>[1];

export interface CenterDialogProps extends Omit<DialogRootProps, "onOpenChange"> {
  onOpenChange?: (open: boolean, details: CenterDialogChangeDetails) => void;
}

export function CenterDialog({ onOpenChange, children, ...props }: CenterDialogProps) {
  const dismissHandlersRef = React.useRef<DialogDismissHandlers>({});
  return (
    <CenterDialogDismissContext.Provider value={dismissHandlersRef}>
      <DialogRoot
        onOpenChange={(next, details) => {
          if (!next && vetoesDismiss(dismissHandlersRef.current, details)) {
            details.cancel();
            return;
          }
          onOpenChange?.(next, details);
        }}
        {...props}
      >
        {children}
      </DialogRoot>
    </CenterDialogDismissContext.Provider>
  );
}

type CenterDialogTriggerProps = Omit<
  React.ComponentPropsWithoutRef<typeof DialogTriggerPrimitive>,
  "className" | "children"
> & {
  className?: string;
  children?: React.ReactNode;
  asChild?: boolean;
};

export const CenterDialogTrigger = React.forwardRef<HTMLButtonElement, CenterDialogTriggerProps>(
  ({ asChild = false, children, render, ...props }, ref) => {
    if (asChild && React.isValidElement(children)) {
      return <DialogTriggerPrimitive ref={ref} render={children} {...props} />;
    }
    return (
      <DialogTriggerPrimitive ref={ref} render={render} {...props}>
        {children}
      </DialogTriggerPrimitive>
    );
  },
);
CenterDialogTrigger.displayName = "CenterDialogTrigger";

type DialogOverlayProps = Omit<
  React.ComponentPropsWithoutRef<typeof DialogBackdropPrimitive>,
  "className" | "children"
> & {
  className?: string;
};

const DialogOverlay = React.forwardRef<HTMLDivElement, DialogOverlayProps>(
  ({ className, ...props }, ref) => (
    <DialogBackdropPrimitive
      ref={ref}
      render={renderOpenDiv}
      data-dialog-backdrop=""
      className={cn(dialogChrome.backdrop, "m-0 size-full", className)}
      {...props}
    />
  ),
);
DialogOverlay.displayName = "DialogOverlay";

export interface CenterDialogContentProps extends Omit<
  React.ComponentPropsWithoutRef<typeof DialogContentPrimitive>,
  "className" | "children"
> {
  className?: string;
  children?: React.ReactNode;
  closeLabel?: string;
  close?: boolean;
  placement?: "center" | "top";
  onOpenAutoFocus?: DialogAutoFocusEventHandler;
  onCloseAutoFocus?: DialogAutoFocusEventHandler;
  onEscapeKeyDown?: (event: KeyboardEvent) => void;
  onInteractOutside?: (event: Event) => void;
}

export const CenterDialogContent = React.forwardRef<HTMLDivElement, CenterDialogContentProps>(
  (
    {
      className,
      children,
      closeLabel = "Close",
      close = true,
      placement = "center",
      initialFocus,
      finalFocus,
      onOpenAutoFocus,
      onCloseAutoFocus,
      onEscapeKeyDown,
      onInteractOutside,
      ...props
    },
    ref,
  ) => {
    const [contentRef, setContentRef] = useForwardedRef(ref);
    const boxRef = useCenterDialogMorph(setContentRef);
    const dismissHandlersRef = React.useContext(CenterDialogDismissContext);

    React.useLayoutEffect(() => {
      if (!dismissHandlersRef) return;
      dismissHandlersRef.current = { onEscapeKeyDown, onInteractOutside };
      return () => {
        dismissHandlersRef.current = {};
      };
    }, [dismissHandlersRef, onEscapeKeyDown, onInteractOutside]);

    const {
      captureOpener,
      initialFocus: resolvedInitialFocus,
      finalFocus: resolvedFinalFocus,
      openerRef,
    } = useDialogOpenerFocus({
      defaultInitialFocus: "auto",
      initialFocus,
      finalFocus,
      onOpenAutoFocus,
      onCloseAutoFocus,
      contentRef,
    });

    const originRef = useDialogOrigin(openerRef);
    const attachRef = React.useCallback(
      (node: HTMLDivElement | null) => {
        captureOpener(node);
        originRef(node);
        boxRef(node);
      },
      [boxRef, captureOpener, originRef],
    );

    return (
      <>
        <DialogOverlay />
        <DialogContentPrimitive
          ref={attachRef}
          initialFocus={resolvedInitialFocus}
          finalFocus={resolvedFinalFocus}
          render={renderOpenDiv}
          className={cn(dialogChrome.surface, "m-0 right-auto bottom-auto max-w-lg", className)}
          data-dialog-surface=""
          data-dialog-top={placement === "top" ? "" : undefined}
          data-lenis-prevent=""
          {...props}
        >
          {children}
          {close && <CenterDialogClose label={closeLabel} className="absolute right-2 top-2" />}
        </DialogContentPrimitive>
      </>
    );
  },
);
CenterDialogContent.displayName = "CenterDialogContent";

export function CenterDialogClose({
  label,
  className,
}: {
  label: string;
  className?: string;
}): React.ReactElement {
  return (
    <DialogClosePrimitive
      render={
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={label}
          className={cn("size-8 shrink-0 pointer-coarse:size-11", className)}
        />
      }
    >
      <X className="size-4" aria-hidden="true" />
    </DialogClosePrimitive>
  );
}

export function NavigationDialogContent({
  children,
  title,
  closeLabel,
  id,
}: {
  children: React.ReactNode;
  title: string;
  closeLabel: string;
  id?: string;
}): React.ReactElement {
  const contentRef = React.useRef<HTMLDivElement>(null);
  const { captureOpener, initialFocus, finalFocus } = useDialogOpenerFocus({
    defaultInitialFocus: "content",
    contentRef,
  });
  const attachRef = React.useCallback(
    (node: HTMLDivElement | null) => {
      captureOpener(node);
      contentRef.current = node;
    },
    [captureOpener],
  );

  return (
    <>
      <DialogBackdropPrimitive
        render={renderOpenDiv}
        data-navigation-scrim=""
        className="fixed inset-0 z-50 m-0 size-full bg-overlay/50 lg:hidden"
      />
      <DialogContentPrimitive
        ref={attachRef}
        id={id}
        initialFocus={initialFocus}
        finalFocus={finalFocus}
        render={renderOpenDiv}
        data-navigation-panel=""
        data-lenis-prevent=""
        className="fixed inset-y-0 left-0 right-auto z-50 m-0 flex h-dvh w-80 max-w-[calc(100%-3rem)] flex-col overflow-hidden border-r border-line bg-canvas pt-(--safe-area-top) pb-(--safe-area-bottom) pl-(--safe-area-left) shadow-overlay outline-none lg:hidden"
      >
        <DialogTitlePrimitive className="sr-only">{title}</DialogTitlePrimitive>
        <DialogClosePrimitive
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="absolute right-2 top-[calc(var(--safe-area-top)+0.4375rem)] z-10 size-8 pointer-coarse:top-[calc(var(--safe-area-top)+0.0625rem)]"
              aria-label={closeLabel}
            />
          }
        >
          <X className="size-4" aria-hidden="true" />
        </DialogClosePrimitive>
        {children}
      </DialogContentPrimitive>
    </>
  );
}

export function CenterStageContent({
  children,
  title,
  className,
  backdropClassName,
  initialFocus,
  finalFocus,
  onKeyDown,
}: {
  children: React.ReactNode;
  title: string;
  className?: string;
  backdropClassName?: string;
  initialFocus?: () => HTMLElement | null;
  finalFocus?: () => HTMLElement | null;
  onKeyDown?: React.KeyboardEventHandler<HTMLDivElement>;
}): React.ReactElement {
  const contentRef = React.useRef<HTMLDivElement>(null);
  const focus = useDialogOpenerFocus({
    defaultInitialFocus: "auto",
    initialFocus,
    finalFocus,
    contentRef,
  });
  const captureOpener = focus.captureOpener;
  const attachRef = React.useCallback(
    (node: HTMLDivElement | null) => {
      captureOpener(node);
      contentRef.current = node;
    },
    [captureOpener],
  );

  return (
    <>
      <DialogOverlay className={backdropClassName} />
      <DialogContentPrimitive
        ref={attachRef}
        initialFocus={focus.initialFocus}
        finalFocus={focus.finalFocus}
        render={renderOpenDiv}
        data-stage-dialog=""
        data-lenis-prevent=""
        onKeyDown={onKeyDown}
        className={cn(
          "fixed left-1/2 top-1/2 z-50 m-0 grid -translate-x-1/2 -translate-y-1/2 place-items-center outline-none",
          className,
        )}
      >
        <DialogTitlePrimitive className="sr-only">{title}</DialogTitlePrimitive>
        {children}
      </DialogContentPrimitive>
    </>
  );
}

export const CenterDialogHeader = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn(dialogChrome.header, className)} {...props} />
);
CenterDialogHeader.displayName = "CenterDialogHeader";

export const CenterDialogBody = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn(dialogChrome.body, className)} {...props} />
);
CenterDialogBody.displayName = "CenterDialogBody";

export const CenterDialogFooter = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn(dialogChrome.footer, className)} {...props} />
);
CenterDialogFooter.displayName = "CenterDialogFooter";

type CenterDialogTitleProps = Omit<
  React.ComponentPropsWithoutRef<typeof DialogTitlePrimitive>,
  "className" | "children"
> & {
  className?: string;
  children?: React.ReactNode;
};

export const CenterDialogTitle = React.forwardRef<HTMLHeadingElement, CenterDialogTitleProps>(
  ({ className, ...props }, ref) => (
    <DialogTitlePrimitive ref={ref} className={cn(dialogChrome.title, className)} {...props} />
  ),
);
CenterDialogTitle.displayName = "CenterDialogTitle";

type CenterDialogDescriptionProps = Omit<
  React.ComponentPropsWithoutRef<typeof DialogDescriptionPrimitive>,
  "className" | "children"
> & {
  className?: string;
  children?: React.ReactNode;
};

export const CenterDialogDescription = React.forwardRef<
  HTMLParagraphElement,
  CenterDialogDescriptionProps
>(({ className, ...props }, ref) => (
  <DialogDescriptionPrimitive
    ref={ref}
    className={cn(dialogChrome.description, className)}
    {...props}
  />
));
CenterDialogDescription.displayName = "CenterDialogDescription";
