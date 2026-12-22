import type { LucideIcon } from "lucide-react";
import { Button, type ButtonProps } from "@medias/ui/button";

interface TopBarButtonProps extends Omit<ButtonProps, "size" | "children" | "aria-label"> {
  icon: LucideIcon;
  label: string;
}

export function TopBarButton({ icon: Icon, label, ...props }: TopBarButtonProps) {
  return (
    <Button size="sm" className="shrink-0 pointer-coarse:min-w-11" aria-label={label} {...props}>
      <Icon className="size-4" aria-hidden="true" />
      <span className="hidden sm:inline">{label}</span>
    </Button>
  );
}
