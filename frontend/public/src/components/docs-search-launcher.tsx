import { Search } from "lucide-react";
import { Button } from "@medias/ui/button";
import { openSearchEvent } from "./docs-tools";

export function DocsSearchLauncher() {
  return (
    <Button
      variant="bare"
      className="docs-launcher"
      aria-haspopup="dialog"
      onClick={() => window.dispatchEvent(new Event(openSearchEvent))}
    >
      <Search aria-hidden="true" />
      <span>What are you trying to do?</span>
      <kbd>Ctrl K</kbd>
    </Button>
  );
}
