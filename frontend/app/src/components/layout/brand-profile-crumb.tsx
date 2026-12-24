import { ChevronRight, ChevronsUpDown } from "lucide-react";
import { Button } from "@medias/ui/button";
import { MorphingText } from "@medias/ui/morphing-text";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@medias/ui/dropdown-menu";
import { brandProfileFilterLabel } from "@/components/workspace/brand-profile-select";
import { ProfileFace } from "@/components/workspace/profile-face";
import { useWorkspace } from "@/context/workspace.context";
import { useI18n } from "@/lib/i18n";

const ALL = "all";

const SEPARATOR = <ChevronRight className="size-4 shrink-0 text-ink-3" />;

export function BrandProfileCrumb() {
  const { brandProfiles, selectedBrandProfile, setSelectedBrandProfileId, isLoading } =
    useWorkspace();
  const { t, language } = useI18n();
  if (brandProfiles.length === 0) {
    if (!isLoading) return null;
    return (
      <>
        <span aria-hidden="true" className="invisible flex shrink-0 items-center gap-2 px-1.5">
          <span className="size-6" />
          <span className="hidden @sm:block">{t("All Brand Profiles")}</span>
          <span className="hidden size-3.5 @3xs:block" />
        </span>
        {SEPARATOR}
      </>
    );
  }
  const selection = selectedBrandProfile?.id ?? ALL;
  const label = brandProfileFilterLabel(selection, brandProfiles, t);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className="min-w-0 shrink gap-2 px-1.5 text-base pointer-coarse:min-w-11"
          >
            <span
              key={selection}
              className="flex shrink-0 transition duration-300 ease-out starting:scale-75 starting:opacity-0 motion-reduce:transition-none"
            >
              <ProfileFace name={selectedBrandProfile?.name ?? null} className="size-6" />
            </span>
            <span className="sr-only @sm:hidden">{label}</span>
            <span className="hidden min-w-0 overflow-hidden whitespace-nowrap @sm:block">
              <MorphingText value={label} locale={language} morphDigits={false} />
            </span>
            <ChevronsUpDown className="hidden size-3.5 text-ink-3 @3xs:block" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" aria-label={t("Brand Profiles")}>
          <DropdownMenuRadioGroup
            value={selection}
            onValueChange={(value) => setSelectedBrandProfileId(value === ALL ? null : value)}
          >
            <DropdownMenuRadioItem value={ALL}>
              <ProfileFace name={null} className="size-6" />
              {t("All Brand Profiles")}
            </DropdownMenuRadioItem>
            {brandProfiles.map((profile) => (
              <DropdownMenuRadioItem key={profile.id} value={profile.id}>
                <ProfileFace name={profile.name} className="size-6" />
                {profile.name}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      {SEPARATOR}
    </>
  );
}
