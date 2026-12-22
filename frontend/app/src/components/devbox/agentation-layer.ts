import "./agentation-layer.css";

const ROOT = "[data-agentation-root]";
const DRAWER = "[data-side-dialog]";

function raise(root: HTMLElement): void {
  if (!root.showPopover) return;
  root.popover = "manual";
  if (root.matches(":popover-open")) root.hidePopover();
  root.showPopover();
}

export function keepAgentationAboveDrawers(): () => void {
  let raised: HTMLElement | null = null;
  const adopt = () => {
    const root = document.querySelector<HTMLElement>(ROOT);
    if (!root || root === raised) return;
    raised = root;
    raise(root);
  };
  const followDrawer = (event: Event) => {
    if (raised && event.target instanceof Element && event.target.matches(`${DRAWER}:popover-open`))
      raise(raised);
  };
  const observer = new MutationObserver(adopt);
  observer.observe(document.body, { childList: true });
  document.addEventListener("toggle", followDrawer, true);
  adopt();
  return () => {
    observer.disconnect();
    document.removeEventListener("toggle", followDrawer, true);
  };
}
