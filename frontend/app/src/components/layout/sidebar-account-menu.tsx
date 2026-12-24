import { ChevronsUpDown, LogOut, Monitor, Moon, Settings, Sun } from "lucide-react";
import { AvatarGenerated } from "@medias/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@medias/ui/dropdown-menu";
import { cn } from "@medias/ui/utils";
import { SidebarIcon, SidebarLabel, SidebarRow } from "@/components/layout/sidebar-row";
import { useWorkspace } from "@/context/workspace.context";
import { useWorkspaceSignOut } from "@/hooks/use-workspace-sign-out";
import { useI18n } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { useFunctionalConsent } from "@/lib/use-cookie-consent";

const ACCOUNT_THEMES = [
  { value: "light", icon: Sun },
  { value: "dark", icon: Moon },
  { value: "system", icon: Monitor },
] as const;

function AccountAvatar({
  seed,
  src,
  className,
}: {
  seed: string;
  src?: string | null;
  className?: string;
}) {
  return (
    <AvatarGenerated
      seed={seed}
      imageSrc={src}
      className={cn("size-6 shrink-0", className)}
      aria-hidden="true"
    />
  );
}

export function AccountIdentity({
  seed,
  src,
  name,
  email,
  className,
}: {
  seed: string;
  src?: string | null;
  name: string;
  email?: string | null;
  className?: string;
}) {
  return (
    <div className={cn("flex min-w-0 items-center gap-2.5", className)}>
      <AccountAvatar seed={seed} src={src} className="size-8" />
      <div className="min-w-0 flex-1">
        <div className="truncate text-(length:--font-size-ui) font-semibold">{name}</div>
        <div className="truncate text-xs text-ink-3">{email}</div>
      </div>
    </div>
  );
}

function ThemeChoice() {
  const { t } = useI18n();
  const { requestedTheme, setTheme } = useTheme();
  const functionalConsent = useFunctionalConsent();
  return (
    <>
      <DropdownMenuLabel>{t("Theme")}</DropdownMenuLabel>
      <DropdownMenuRadioGroup
        variant="segment"
        value={requestedTheme}
        onValueChange={(value) => {
          const theme = ACCOUNT_THEMES.find((option) => option.value === value);
          if (theme) setTheme(theme.value);
        }}
        aria-label={t("Theme")}
        className="mx-1.5 mb-1.5 flex"
      >
        {ACCOUNT_THEMES.map(({ value, icon: Icon }) => (
          <DropdownMenuRadioItem key={value} value={value} variant="segment">
            <Icon className="size-3.25" aria-hidden="true" />
            {value === "light" ? t("Light") : value === "dark" ? t("Dark") : t("System")}
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
      {functionalConsent !== true && (
        <p className="mx-2 mb-2 text-xs leading-relaxed text-ink-3">
          {t("Saving your preference across visits requires functional cookie consent.")}
        </p>
      )}
    </>
  );
}

export function SidebarAccountMenu({
  collapsed,
  onOpenSettings,
}: {
  collapsed: boolean;
  onOpenSettings: () => void;
}) {
  const { user } = useWorkspace();
  const { t } = useI18n();
  const handleSignOut = useWorkspaceSignOut();
  const accountSeed = user?.email ?? user?.id ?? user?.name ?? "medias-user";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <SidebarRow
          collapsed={collapsed}
          tip={t("Account menu")}
          className="h-9"
          data-stage-spot="account"
          aria-label={t("Account menu")}
        >
          <SidebarIcon>
            <AccountAvatar seed={accountSeed} src={user?.avatarUrl} />
          </SidebarIcon>
          <SidebarLabel collapsed={collapsed} className="font-medium text-ink">
            {user?.name || t("Creator")}
          </SidebarLabel>
          <ChevronsUpDown
            className={cn(
              "mr-2 size-3.25 shrink-0 text-ink-3 transition-opacity motion-reduce:transition-none",
              collapsed && "opacity-0",
            )}
          />
        </SidebarRow>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side="top"
        align="start"
        sideOffset={8}
        highlight={false}
        className="max-w-65"
        aria-label={t("Account menu")}
      >
        <AccountIdentity
          seed={accountSeed}
          src={user?.avatarUrl}
          name={user?.name || t("Creator")}
          email={user?.email}
          className="px-2 pb-2.5 pt-2"
        />
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onOpenSettings}>
          <Settings className="size-3.75" />
          {t("Account settings")}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <ThemeChoice />
        <DropdownMenuSeparator />
        <DropdownMenuItem tone="danger" onSelect={() => void handleSignOut()}>
          <LogOut className="size-3.75" />
          {t("Sign out")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
