import { Toaster as DingToaster, toast } from "@yusufceng1z/ding-react";
import { useEffect, useRef, type ReactElement, type RefObject } from "react";

interface ToasterProps {
  labels?: {
    region?: string;
    dismiss?: string;
  };
}

function useTopLayer(): RefObject<HTMLDivElement | null> {
  const layerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const layer = layerRef.current;
    if (!layer?.showPopover) return;
    layer.popover = "manual";
    let count = 0;
    const lift = () => {
      if (layer.matches(":popover-open")) layer.hidePopover();
      layer.showPopover();
    };
    const unsubscribe = toast.subscribe(() => {
      const next = toast.getState().toasts.length;
      if (next > count) lift();
      count = next;
    });
    const onToggle = (event: Event) => {
      const opened = "newState" in event && event.newState === "open";
      if (opened && event.target !== layer && count > 0) lift();
    };
    lift();
    document.addEventListener("toggle", onToggle, true);
    return () => {
      unsubscribe();
      document.removeEventListener("toggle", onToggle, true);
      layer.removeAttribute("popover");
    };
  }, []);

  return layerRef;
}

export function Toaster({ labels }: ToasterProps): ReactElement {
  const layerRef = useTopLayer();
  return (
    <div
      ref={layerRef}
      className="pointer-events-none fixed inset-0 m-0 size-full max-h-none max-w-none overflow-visible border-0 bg-transparent p-0"
    >
      <DingToaster position="bottom-right" theme="system" labels={labels} />
    </div>
  );
}
