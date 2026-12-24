import * as React from "react";
import {
  Dialog as DialogRoot,
  DialogClose as DialogClosePrimitive,
  DialogContent as DialogContentPrimitive,
  DialogDescription as DialogDescriptionPrimitive,
  DialogTitle as DialogTitlePrimitive,
} from "@ui-sdk/react/dialog";
import { X } from "lucide-react";
import { Button } from "./button";
import { useDialogOpenerFocus } from "./dialog-opener-focus";
import { useExitOnRemoval } from "./side-dialog-exit";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "./tooltip";
import { cn } from "@medias/ui/utils";
import { renderOpenDiv } from "../primitives/state-render";

const BLOCKED_DISMISS_REASONS = new Set<string>(["outside-press", "focus-out"]);
const BLOCKING_OVERLAY_SELECTOR = [
  '[role="dialog"][aria-modal="true"][data-state="open"]:not([hidden])',
  '[role="alertdialog"][data-state="open"]:not([hidden])',
  '[role="menu"][data-state="open"]:not([hidden])',
  '[role="listbox"][data-state="open"]:not([hidden])',
  '[data-slot="popover-content"][data-state="open"]:not([hidden])',
  '[data-menu-surface][data-state="open"]:not([hidden])',
  "#feedback-cursor-styles",
].join(", ");
const OCCUPIED_SELECTOR = [
  "a, button, input, select, textarea, label, summary, article, tr",
  '[role="button"], [role="checkbox"], [role="tab"], [role="menuitem"], [role="option"]',
  '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]',
  '[data-menu-surface], [data-slot="popover-content"], [data-island], [data-devbox], .tst-viewport',
  "[data-feedback-toolbar], [data-annotation-popup], [data-annotation-marker]",
].join(", ");

export interface SideDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  bodyClassName?: string;
  className?: string;
  closeLabel?: string;
  dismissOnEmptyPress?: boolean;
}

const WIDTH_PROPERTY = "--side-dialog-width";

function usePublishedWidth(open: boolean, node: HTMLElement | null) {
  React.useLayoutEffect(() => {
    if (!open || !node) return;
    const root = document.documentElement;
    const publish = () => root.style.setProperty(WIDTH_PROPERTY, `${node.offsetWidth}px`);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(publish);
    observer?.observe(node);
    publish();
    return () => {
      observer?.disconnect();
      root.style.removeProperty(WIDTH_PROPERTY);
    };
  }, [open, node]);
}

export function SideDialog({
  open,
  onOpenChange,
  title,
  description,
  subtitle,
  actions,
  children,
  bodyClassName,
  className,
  closeLabel = "Close",
  dismissOnEmptyPress = false,
}: SideDialogProps): React.ReactElement {
  const contentRef = React.useRef<HTMLDivElement | null>(null);
  const [content, setContent] = React.useState<HTMLDivElement | null>(null);
  usePublishedWidth(open, content);
  useExitOnRemoval(open, content);
  const { captureOpener, initialFocus, finalFocus, restoreOpenerFocus } = useDialogOpenerFocus({
    defaultInitialFocus: "content",
    contentRef,
  });
  const attachRef = React.useCallback(
    (node: HTMLDivElement | null) => {
      captureOpener(node);
      contentRef.current = node;
      setContent(node);
    },
    [captureOpener],
  );
  const hasDescription = description !== undefined && description !== null && description !== false;

  const close = React.useEffectEvent(() => onOpenChange(false));

  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing || event.defaultPrevented) return;
      // Yield Escape to any open modal dialog, alert dialog, menu surface, listbox, or popover above this drawer.
      if (document.querySelector(BLOCKING_OVERLAY_SELECTOR)) return;
      event.preventDefault();
      event.stopPropagation();
      close();
      restoreOpenerFocus();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, restoreOpenerFocus]);

  React.useEffect(() => {
    if (!open || !dismissOnEmptyPress) return;
    let armed = false;
    const arm = (event: PointerEvent) => {
      const target = event.target;
      armed =
        event.button === 0 &&
        target instanceof Element &&
        !contentRef.current?.contains(target) &&
        !target.closest(OCCUPIED_SELECTOR) &&
        !document.querySelector(BLOCKING_OVERLAY_SELECTOR);
    };
    const dismiss = () => {
      if (!armed) return;
      armed = false;
      if (!window.getSelection()?.toString()) close();
    };
    window.addEventListener("pointerdown", arm, true);
    window.addEventListener("click", dismiss, true);
    return () => {
      window.removeEventListener("pointerdown", arm, true);
      window.removeEventListener("click", dismiss, true);
    };
  }, [open, dismissOnEmptyPress]);

  return (
    <DialogRoot
      open={open}
      modal={false}
      closeOnOutsidePress={false}
      onOpenChange={(next, details) => {
        if (!next && BLOCKED_DISMISS_REASONS.has(details.reason)) {
          details.cancel();
          return;
        }
        onOpenChange(next);
      }}
    >
      <DialogContentPrimitive
        ref={attachRef}
        data-side-dialog=""
        initialFocus={initialFocus}
        finalFocus={finalFocus}
        render={renderOpenDiv}
        className={cn(
          "fixed inset-y-0 right-0 left-auto z-50 m-0 flex h-dvh w-full min-w-0 flex-col overflow-hidden border-l border-line bg-surface pt-(--safe-area-top) shadow-overlay outline-none sm:max-w-155",
          className,
        )}
      >
        <TooltipProvider>
          <header className="flex min-h-14 shrink-0 items-center gap-2 border-b border-line py-2 pl-4 pr-3 sm:pl-6">
            <div className="min-w-0 flex-1">
              <DialogTitlePrimitive className="line-clamp-2 text-base font-semibold leading-snug text-ink">
                {title}
              </DialogTitlePrimitive>
              {subtitle}
              {hasDescription && (
                <DialogDescriptionPrimitive className="sr-only">
                  {description}
                </DialogDescriptionPrimitive>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1">{actions}</div>
            <Tooltip>
              <TooltipTrigger asChild>
                <DialogClosePrimitive
                  render={
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8 shrink-0"
                      aria-label={closeLabel}
                    />
                  }
                >
                  <X className="size-4" aria-hidden="true" />
                </DialogClosePrimitive>
              </TooltipTrigger>
              <TooltipContent>{closeLabel}</TooltipContent>
            </Tooltip>
          </header>
        </TooltipProvider>
        <div
          data-lenis-prevent=""
          data-side-dialog-body=""
          className={cn(
            "relative min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-(--safe-content-bottom) pt-4 sm:px-6 sm:pb-8 sm:pt-5",
            bodyClassName,
          )}
        >
          {children}
        </div>
      </DialogContentPrimitive>
    </DialogRoot>
  );
}
