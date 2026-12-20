import type { ReactElement } from "react";
import { ThemeIcon } from "@medias/ui/preference-icons";
import { useThemeController } from "@medias/ui/theme-controller-react";

export function ThemeToggle(): ReactElement {
  const { controller, state } = useThemeController();
  const action = `Switch to ${state.theme === "dark" ? "light" : "dark"} theme`;
  return (
    <button
      type="button"
      className="header-icon-button"
      aria-label={action}
      title={action}
      onClick={controller.toggleTheme}
    >
      <ThemeIcon />
    </button>
  );
}
