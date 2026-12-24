import { Fragment, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import {
  CreditCard,
  Database,
  Eye,
  LogOut,
  Languages,
  Monitor,
  Moon,
  Palette,
  Send,
  ShieldCheck,
  Sun,
  UserRound,
  Users,
} from "lucide-react";
import { useSearchParamsState } from "@/lib/navigation";
import { Button } from "@medias/ui/button";
import { SectionCard, Field, FieldList } from "@medias/ui/section-card";
import { SegmentedControl } from "@medias/ui/segmented-control";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
} from "@medias/ui/select";
import { SidebarGlideHighlight } from "@medias/ui/sidebar-glide-highlight";
import { cn } from "@medias/ui/utils";
import { useWorkspaceSignOut } from "@/hooks/use-workspace-sign-out";
import { useWorkspace } from "@/context/workspace.context";
import { useTheme } from "@/lib/theme";
import { supportedLanguages, useI18n } from "@/lib/i18n";
import { AccountSecurity } from "@/components/auth/account-security";
import { PrivacySettings } from "@/components/settings/privacy-settings";
import { PublishingPreferencesSection } from "@/components/settings/publishing-preferences-section";
import { BillingSettingsSection } from "@/components/settings/billing-settings-section";
import { DataSettingsSection } from "@/components/settings/data-settings-section";
import { useWorkspaceEntitlements } from "@/lib/queries";
import SettingsPage from "@/app/(dashboard)/settings/page";

const SECTION_IDS = [
  "appearance",
  "language",
  "publishing",
  "account",
  "privacy",
  "security",
  "billing",
  "data",
] as const;
type SettingsSection = (typeof SECTION_IDS)[number] | "administration";
const LANGUAGE_CODES = supportedLanguages.map(({ code }) => code);

const SECTION_GROUPS = [
  { id: "general", label: "General", sections: ["appearance", "language", "publishing"] },
  { id: "account", label: "Account", sections: ["account", "privacy", "security", "data"] },
  { id: "workspace", label: "Workspace", sections: ["administration", "billing"] },
] as const satisfies readonly {
  id: string;
  label: string;
  sections: readonly SettingsSection[];
}[];

function PreviewLines() {
  return (
    <>
      <span className="h-1 rounded-sm bg-line-strong" />
      <span className="h-1 w-[70%] rounded-sm bg-accent" />
      <span className="h-1 rounded-sm bg-line-strong" />
    </>
  );
}

function visibleSectionGroups(canManageSettings: boolean, billingConfigured: boolean) {
  return SECTION_GROUPS.flatMap((group) => {
    const visibleSections = group.sections.filter((id) => {
      if (id === "billing") return billingConfigured;
      return canManageSettings || (id !== "publishing" && id !== "administration");
    });
    return visibleSections.length > 0 ? [{ ...group, sections: visibleSections }] : [];
  });
}

function LanguageSection() {
  const { t, language, setLanguage } = useI18n();
  return (
    <SectionCard
      title={t("Interface language")}
      description={t("Saving your preference across visits requires functional cookie consent.")}
    >
      <SegmentedControl
        options={LANGUAGE_CODES}
        value={language}
        onChange={setLanguage}
        label={t("Language")}
        wrap
        renderOption={(code) =>
          supportedLanguages.find((option) => option.code === code)?.label ?? code
        }
      />
    </SectionCard>
  );
}

function AccountSection() {
  const { t } = useI18n();
  const { user, workspaceName } = useWorkspace();
  const handleSignOut = useWorkspaceSignOut();
  return (
    <SectionCard
      title={t("Account")}
      footer={
        <Button variant="danger" onClick={() => void handleSignOut()}>
          <LogOut className="size-4" />
          {t("Sign out")}
        </Button>
      }
    >
      <FieldList>
        <Field label={t("Name")}>{user?.name ?? "—"}</Field>
        <Field label={t("Email")}>{user?.email ?? "—"}</Field>
        <Field label={t("Workspace")}>{workspaceName ?? "Medias"}</Field>
      </FieldList>
    </SectionCard>
  );
}

function AppearanceSection() {
  const { requestedTheme, setTheme } = useTheme();
  const { t } = useI18n();
  return (
    <SectionCard
      title={t("Theme")}
      description={t("Saving your preference across visits requires functional cookie consent.")}
    >
      <div className="grid grid-cols-3 gap-2 @md:gap-3">
        {(["light", "dark", "system"] as const).map((theme) => {
          const Icon = theme === "light" ? Sun : theme === "dark" ? Moon : Monitor;
          return (
            <Button
              key={theme}
              variant="outline"
              aria-pressed={requestedTheme === theme}
              onClick={() => setTheme(theme)}
              className={cn(
                "h-auto w-full min-w-0 flex-col items-stretch gap-2 rounded-card p-2 @md:gap-3 @md:p-3",
                requestedTheme === theme &&
                  "border-accent bg-accent-tint shadow-none hover:bg-accent-tint",
              )}
            >
              <span
                data-palette={theme === "system" ? undefined : theme}
                className="grid h-16 grid-cols-[28%_1fr] overflow-hidden rounded-chip border border-line @md:h-22"
                aria-hidden="true"
              >
                <span className="flex flex-col gap-2 bg-canvas px-1 py-3 @md:px-2">
                  <PreviewLines />
                </span>
                <span className="flex flex-col gap-2 bg-page px-1 py-3 @md:px-2">
                  <PreviewLines />
                </span>
              </span>
              <span className="flex flex-col items-center gap-1 @md:flex-row @md:gap-2">
                <Icon className="size-4" />
                {theme === "light" ? t("Light") : theme === "dark" ? t("Dark") : t("System")}
              </span>
            </Button>
          );
        })}
      </div>
    </SectionCard>
  );
}

export default function WorkspaceSettings() {
  const {
    canManageSettings,
    sessionScope,
    workspaces,
    isLoading: workspaceLoading,
  } = useWorkspace();
  const { t } = useI18n();
  const sections = useMemo<
    Record<SettingsSection, { label: string; navLabel: string; icon: typeof Palette; tint: string }>
  >(
    () => ({
      billing: {
        label: t("Billing"),
        navLabel: t("Billing"),
        icon: CreditCard,
        tint: "text-green",
      },
      data: {
        label: t("Your data"),
        navLabel: t("Your data"),
        icon: Database,
        tint: "text-teal",
      },
      administration: {
        label: t("Administration"),
        navLabel: t("Administration"),
        icon: Users,
        tint: "text-orange",
      },
      appearance: {
        label: t("Appearance"),
        navLabel: t("Appearance"),
        icon: Palette,
        tint: "text-accent",
      },
      language: {
        label: t("Language"),
        navLabel: t("Language"),
        icon: Languages,
        tint: "text-teal",
      },
      publishing: {
        label: t("Publishing"),
        navLabel: t("Publishing"),
        icon: Send,
        tint: "text-accent",
      },
      account: {
        label: t("Account and workspace"),
        navLabel: t("Account"),
        icon: UserRound,
        tint: "text-green",
      },
      privacy: {
        label: t("Privacy"),
        navLabel: t("Privacy"),
        icon: Eye,
        tint: "text-orange",
      },
      security: {
        label: t("Account security"),
        navLabel: t("Security"),
        icon: ShieldCheck,
        tint: "text-green",
      },
    }),
    [t],
  );
  const [searchParams, setSearchParams] = useSearchParamsState();
  const billingScope = sessionScope.workspaceId
    ? sessionScope
    : { ...sessionScope, workspaceId: workspaces[0]?.id ?? null };
  const billingQuery = useWorkspaceEntitlements(billingScope);
  const requestedSection = searchParams.get("section");
  const visibleGroups = visibleSectionGroups(
    canManageSettings,
    billingQuery.data?.billing.configured === true,
  );
  const sectionIds: readonly SettingsSection[] = visibleGroups.flatMap((group) => group.sections);
  const section = sectionIds.find((id) => id === requestedSection) ?? "appearance";
  const current = sections[section];
  const navRef = useRef<HTMLElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const CurrentIcon = current.icon;

  useEffect(() => {
    if (requestedSection === null || requestedSection === section) return;
    if (workspaceLoading) return;
    if (billingScope.workspaceId !== null && billingQuery.isPending) return;
    setSearchParams({ section }, { replace: true });
  }, [
    billingQuery.isPending,
    billingScope.workspaceId,
    requestedSection,
    section,
    setSearchParams,
    workspaceLoading,
  ]);

  const previousSectionRef = useRef(section);
  useLayoutEffect(() => {
    if (previousSectionRef.current === section) return;
    previousSectionRef.current = section;
    if (contentRef.current) contentRef.current.scrollTop = 0;
  }, [section]);
  return (
    <div className="@container h-full min-h-0 bg-surface">
      <div className="grid h-full min-h-0 grid-rows-[auto_minmax(0,1fr)] @2xl:grid-cols-[220px_minmax(0,1fr)] @2xl:grid-rows-1">
        <div className="px-4 pt-3 @2xl:hidden">
          <Select
            value={section}
            onValueChange={(value) => {
              const next = sectionIds.find((id) => id === value);
              if (next) setSearchParams({ section: next });
            }}
          >
            <SelectTrigger aria-label={t("Settings sections")}>
              <div className="flex min-w-0 items-center gap-2">
                <CurrentIcon className={cn("size-4 shrink-0", current.tint)} aria-hidden="true" />
                <span className="truncate">{current.navLabel}</span>
              </div>
            </SelectTrigger>
            <SelectContent aria-label={t("Settings sections")}>
              {visibleGroups.map((group, groupIndex) => (
                <Fragment key={group.id}>
                  {groupIndex > 0 && <SelectSeparator />}
                  {group.sections.map((id) => {
                    const Icon = sections[id].icon;
                    return (
                      <SelectItem key={id} value={id}>
                        <span className="flex items-center gap-2">
                          <Icon className={cn("size-4", sections[id].tint)} aria-hidden="true" />
                          {sections[id].navLabel}
                        </span>
                      </SelectItem>
                    );
                  })}
                </Fragment>
              ))}
            </SelectContent>
          </Select>
        </div>
        <nav
          ref={navRef}
          aria-label={t("Settings sections")}
          className="relative hidden flex-col gap-1 overflow-y-auto bg-surface px-2.5 py-5 @2xl:flex"
        >
          <SidebarGlideHighlight containerRef={navRef} snapThreshold={12} />
          {visibleGroups.map((group) => (
            <div
              key={group.id}
              role="group"
              aria-label={t(group.label)}
              className="flex flex-col gap-1"
            >
              <span className="block px-2 pb-1 pt-2 text-(length:--font-size-micro) font-semibold uppercase tracking-wide text-ink-3">
                {t(group.label)}
              </span>
              {group.sections.map((id) => {
                const Icon = sections[id].icon;
                const isCurrent = section === id;
                return (
                  <Button
                    key={id}
                    variant={isCurrent ? "secondary" : "ghost"}
                    data-sidebar-item=""
                    className={cn(
                      "relative z-10 h-8 shrink-0 justify-start px-2 text-(length:--font-size-control) font-normal",
                      isCurrent ? "hover:bg-secondary" : "hover:bg-transparent",
                    )}
                    aria-current={isCurrent ? "page" : undefined}
                    onClick={() => setSearchParams({ section: id })}
                  >
                    <Icon className={cn("size-3.5", sections[id].tint)} />
                    {sections[id].navLabel}
                  </Button>
                );
              })}
            </div>
          ))}
        </nav>
        <div
          ref={contentRef}
          className={cn(
            "min-h-0 min-w-0 overflow-y-auto px-4 pt-4 @2xl:px-6 @2xl:pt-6",
            section === "administration" ? "pb-20 @2xl:pb-6" : "pb-20",
          )}
        >
          <div
            className={cn(
              "w-full",
              section === "administration"
                ? "max-w-300 @2xl:flex @2xl:h-full @2xl:min-h-120 @2xl:flex-col"
                : "max-w-2xl",
            )}
          >
            <h1 className="sr-only">{current.label}</h1>
            {section === "appearance" && <AppearanceSection />}
            {section === "language" && <LanguageSection />}
            {section === "account" && <AccountSection />}
            {section === "security" && <AccountSecurity />}
            {section === "privacy" && <PrivacySettings />}
            {section === "data" && <DataSettingsSection />}
            {section === "publishing" && <PublishingPreferencesSection />}
            {section === "billing" && <BillingSettingsSection />}
            {section === "administration" && <SettingsPage />}
          </div>
        </div>
      </div>
    </div>
  );
}
