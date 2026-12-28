import { useEffect, useState, useSyncExternalStore } from "react";
import { Menu, Search } from "lucide-react";
import { Button } from "@medias/ui/button";
import { ThemeIcon } from "@medias/ui/preference-icons";
import { SideDialog } from "@medias/ui/side-dialog";
import { useThemeController } from "@medias/ui/theme-controller-react";
import { DocsNav } from "./docs-nav";
import { DocsSearch } from "./docs-search";
import type { GuideSection } from "../lib/source";

export const openSearchEvent = "medias:docs-search";

function watchTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ["class"] });
  return () => observer.disconnect();
}

function ThemeToggle() {
  const dark = useSyncExternalStore(
    watchTheme,
    () => document.documentElement.classList.contains("dark"),
    () => null,
  );
  const { controller } = useThemeController();
  const label = dark === null ? "Switch theme" : `Switch to ${dark ? "light" : "dark"} theme`;

  return (
    <Button
      variant="ghost"
      size="icon"
      className="header-icon-button"
      aria-label={label}
      title={label}
      onClick={controller.toggleTheme}
    >
      <ThemeIcon />
    </Button>
  );
}

export function DocsTools({
  sections,
  current,
  signIn,
}: {
  sections: GuideSection[];
  current: string;
  signIn: string;
}) {
  const [searching, setSearching] = useState(false);
  const [browsing, setBrowsing] = useState(false);

  useEffect(() => {
    const open = () => setSearching(true);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey)) return;
      event.preventDefault();
      setSearching(true);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener(openSearchEvent, open);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener(openSearchEvent, open);
    };
  }, []);

  return (
    <div className="docs-prefs">
      <Button
        variant="bare"
        className="docs-search-trigger"
        aria-label="Search documentation"
        aria-haspopup="dialog"
        onClick={() => setSearching(true)}
      >
        <Search aria-hidden="true" />
        <span>Search the guides</span>
        <kbd>Ctrl K</kbd>
      </Button>
      <ThemeToggle />
      <Button
        variant="ghost"
        size="icon"
        className="header-icon-button docs-menu-button"
        aria-label="Open guide menu"
        aria-haspopup="dialog"
        onClick={() => setBrowsing(true)}
      >
        <Menu aria-hidden="true" />
      </Button>
      <DocsSearch sections={sections} open={searching} onOpenChange={setSearching} />
      <SideDialog open={browsing} onOpenChange={setBrowsing} title="Guides" closeLabel="Close">
        <div className="landing docs docs-drawer">
          <DocsNav sections={sections} current={current} />
          <a className="landing-link landing-primary" href={signIn}>
            Get started
          </a>
        </div>
      </SideDialog>
    </div>
  );
}
