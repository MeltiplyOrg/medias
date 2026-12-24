import * as React from "react";
import type { DialogFinalFocus, DialogInitialFocus } from "@ui-sdk/react/dialog";

export type DialogAutoFocusEventHandler = (event: Event) => void;

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "area[href]",
  'button:not([disabled]):not([aria-disabled="true"])',
  'input:not([disabled]):not([type="hidden"])',
  "select:not([disabled])",
  "textarea:not([disabled])",
  "iframe",
  '[contenteditable]:not([contenteditable="false"])',
  '[tabindex]:not([tabindex="-1"])',
].join(",");

function findAutoFocusTarget(
  container: HTMLElement | null,
  preferClose: boolean,
): HTMLElement | null {
  if (!container) return null;
  const autofocus = container.querySelector<HTMLElement>("[autofocus]");
  if (autofocus) return autofocus;
  if (preferClose) {
    const close = container.querySelector<HTMLElement>(
      '[data-slot="alert-dialog-close"]:not([disabled]):not([aria-disabled="true"])',
    );
    if (close) return close;
  }
  return container.querySelector<HTMLElement>(FOCUSABLE_SELECTOR) ?? container;
}

function isFocusResolver(value: DialogInitialFocus): value is () => HTMLElement | null | undefined {
  return typeof value === "function";
}

function resolveRequestedInitialFocus(
  requested: DialogInitialFocus,
  content: HTMLElement | null,
  preferClose: boolean,
): HTMLElement | null {
  if (isFocusResolver(requested)) return requested() ?? null;
  if (requested instanceof HTMLElement) return requested;
  if (requested === "content") return content;
  if (requested === "none") return null;
  if (requested === "auto") return findAutoFocusTarget(content, preferClose);
  return content?.querySelector<HTMLElement>(requested) ?? content;
}

function invokeCloseAutoFocus(
  handler: DialogAutoFocusEventHandler,
  opener: HTMLElement | null,
): void {
  const event = new Event("dialog.closeAutoFocus", { cancelable: true });
  handler(event);
  if (!event.defaultPrevented && opener?.isConnected) {
    opener.focus({ preventScroll: true });
  }
}

function shouldRestoreOpenerOnUnmount(opener: HTMLElement): boolean {
  const active = document.activeElement;
  return (
    !active ||
    active === document.body ||
    active.hasAttribute("data-dialog-backdrop") ||
    (opener.closest('[role="dialog"], [role="alertdialog"]') !== null && active !== opener)
  );
}

function resolveOpenAutoFocus(
  handler: DialogAutoFocusEventHandler | undefined,
  requested: DialogInitialFocus,
  content: HTMLElement | null,
  preferCloseOnAuto: boolean,
): HTMLElement | null {
  const event = new Event("dialog.openAutoFocus", { cancelable: true });
  handler?.(event);
  if (event.defaultPrevented) {
    const directed = document.activeElement;
    return directed instanceof HTMLElement && directed !== document.body ? directed : content;
  }
  return resolveRequestedInitialFocus(requested, content, preferCloseOnAuto);
}

function focusOnceShown(opener: HTMLElement): void {
  const cover = opener.closest("[hidden]");
  if (!cover) return;
  const stop = () => {
    observer.disconnect();
    window.removeEventListener("pointerdown", stop, true);
    window.removeEventListener("keydown", stop, true);
  };
  const observer = new MutationObserver(() => {
    if (cover.hasAttribute("hidden")) return;
    stop();
    opener.focus({ preventScroll: true });
  });
  observer.observe(cover, { attributes: true, attributeFilter: ["hidden"] });
  window.addEventListener("pointerdown", stop, true);
  window.addEventListener("keydown", stop, true);
}

function focusCapturedOpener(openerRef: React.RefObject<HTMLElement | null>): HTMLElement | null {
  const opener = openerRef.current;
  if (!opener?.isConnected) {
    openerRef.current = null;
    return null;
  }
  opener.focus({ preventScroll: true });
  if (document.activeElement === opener) {
    openerRef.current = null;
    return opener;
  }
  focusOnceShown(opener);
  return null;
}

interface UseDialogOpenerFocusOptions {
  defaultInitialFocus?: DialogInitialFocus;
  preferCloseOnAuto?: boolean;
  initialFocus?: DialogInitialFocus;
  finalFocus?: DialogFinalFocus;
  onOpenAutoFocus?: DialogAutoFocusEventHandler;
  onCloseAutoFocus?: DialogAutoFocusEventHandler;
  contentRef: React.RefObject<HTMLElement | null>;
}

export function useDialogOpenerFocus({
  defaultInitialFocus = "auto",
  preferCloseOnAuto = false,
  initialFocus,
  finalFocus,
  onOpenAutoFocus,
  onCloseAutoFocus,
  contentRef,
}: UseDialogOpenerFocusOptions) {
  const openerRef = React.useRef<HTMLElement | null>(null);
  const mountedRef = React.useRef(false);
  const onOpenAutoFocusRef = React.useRef(onOpenAutoFocus);
  const onCloseAutoFocusRef = React.useRef(onCloseAutoFocus);
  const finalFocusRef = React.useRef(finalFocus);
  React.useLayoutEffect(() => {
    onOpenAutoFocusRef.current = onOpenAutoFocus;
    onCloseAutoFocusRef.current = onCloseAutoFocus;
    finalFocusRef.current = finalFocus;
  });
  const hasOpenAutoFocus = onOpenAutoFocus !== undefined;
  const hasCloseAutoFocus = onCloseAutoFocus !== undefined;

  const restoreOpenerFocus = React.useCallback(() => focusCapturedOpener(openerRef), []);

  const captureOpener = React.useCallback(
    (node: HTMLElement | null) => {
      if (node) {
        mountedRef.current = true;
        const active = document.activeElement;
        if (active instanceof HTMLElement && active !== document.body && !node.contains(active)) {
          openerRef.current = active;
        }
        return;
      }
      if (!mountedRef.current) return;
      mountedRef.current = false;
      if (finalFocusRef.current !== undefined) return;
      if (onCloseAutoFocusRef.current) {
        const opener = openerRef.current;
        openerRef.current = null;
        invokeCloseAutoFocus(onCloseAutoFocusRef.current, opener);
        return;
      }
      queueMicrotask(() => {
        const opener = openerRef.current;
        if (opener?.isConnected && shouldRestoreOpenerOnUnmount(opener)) restoreOpenerFocus();
      });
    },
    [restoreOpenerFocus],
  );

  const resolvedInitialFocus = React.useMemo<DialogInitialFocus>(() => {
    const requested = initialFocus ?? defaultInitialFocus;
    if (!hasOpenAutoFocus) return requested;
    return () =>
      resolveOpenAutoFocus(
        onOpenAutoFocusRef.current,
        requested,
        contentRef.current,
        preferCloseOnAuto,
      );
  }, [contentRef, defaultInitialFocus, hasOpenAutoFocus, initialFocus, preferCloseOnAuto]);

  const resolvedFinalFocus = React.useMemo<DialogFinalFocus>(() => {
    if (finalFocus !== undefined) return finalFocus;
    if (hasCloseAutoFocus) return "none";
    return () => restoreOpenerFocus() ?? undefined;
  }, [finalFocus, hasCloseAutoFocus, restoreOpenerFocus]);

  return {
    captureOpener,
    initialFocus: resolvedInitialFocus,
    finalFocus: resolvedFinalFocus,
    openerRef,
    restoreOpenerFocus,
  };
}
