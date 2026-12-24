export interface DialogDismissHandlers {
  onEscapeKeyDown?: (event: KeyboardEvent) => void;
  onInteractOutside?: (event: Event) => void;
}

function callWithOwnVeto<E extends Event>(handler: (event: E) => void, event: E): boolean {
  let vetoed = false;
  const originalPreventDefault = event.preventDefault;
  const hasOwnPreventDefault = Object.prototype.hasOwnProperty.call(event, "preventDefault");
  Object.defineProperty(event, "preventDefault", {
    configurable: true,
    writable: true,
    value() {
      vetoed = true;
      originalPreventDefault.call(event);
    },
  });
  try {
    handler(event);
  } finally {
    if (hasOwnPreventDefault) {
      Object.defineProperty(event, "preventDefault", {
        configurable: true,
        writable: true,
        value: originalPreventDefault,
      });
    } else {
      delete (event as { preventDefault?: () => void }).preventDefault;
    }
  }
  return vetoed;
}

export function vetoesDismiss(
  { onEscapeKeyDown, onInteractOutside }: DialogDismissHandlers,
  { reason, event }: { reason: string; event?: Event },
): boolean {
  if (reason === "escape-key" && onEscapeKeyDown) {
    const escape =
      event instanceof KeyboardEvent
        ? event
        : new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    return callWithOwnVeto(onEscapeKeyDown, escape);
  }
  if (reason === "outside-press" && onInteractOutside) {
    const outside = event ?? new Event("interact-outside", { cancelable: true });
    return callWithOwnVeto(onInteractOutside, outside);
  }
  return false;
}
