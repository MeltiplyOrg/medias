import { BookOpen, CircleHelp, Mail, MessageSquarePlus } from "lucide-react";
import { Button } from "@medias/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@medias/ui/dropdown-menu";
import { useI18n } from "@/lib/i18n";

const HELP_LINKS = {
  docs: "https://meltiply.com/medias/docs",
  issue: "https://github.com/MeltiplyOrg/medias/issues/new",
  email: "mailto:support@medias.meltiply.com",
} as const;

export function HelpMenu() {
  const { t } = useI18n();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="shrink-0 rounded-full text-ink-3"
          aria-label={t("Help and resources")}
          title={t("Help and resources")}
        >
          <CircleHelp className="size-4" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} aria-label={t("Help and resources")}>
        <DropdownMenuItem
          render={(props) => (
            <a {...props} href={HELP_LINKS.docs} target="_blank" rel="noreferrer" />
          )}
        >
          <BookOpen className="size-3.75" aria-hidden="true" />
          {t("Docs & SDK")}
        </DropdownMenuItem>
        <DropdownMenuItem
          render={(props) => (
            <a {...props} href={HELP_LINKS.issue} target="_blank" rel="noreferrer" />
          )}
        >
          <MessageSquarePlus className="size-3.75" aria-hidden="true" />
          {t("Report an issue or suggest a feature")}
        </DropdownMenuItem>
        <DropdownMenuItem render={(props) => <a {...props} href={HELP_LINKS.email} />}>
          <Mail className="size-3.75" aria-hidden="true" />
          {t("Email support")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
