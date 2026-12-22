import { ChevronsUpDown, Layers } from "lucide-react";
import { AvatarGenerated } from "@medias/ui/avatar";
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
import { useWorkspace } from "@/context/workspace.context";
import { useI18n } from "@/lib/i18n";

const ALL = "all";

function ProfileFace({ name }: { name: string | null }) {
  if (name === null) {
    return (
      <span
        aria-hidden="true"
        className="flex size-6 shrink-0 items-center justify-center rounded-full bg-inset text-ink-3"
      >
        <Layers className="size-3.5" />
      </span>
    );
  }
  return <AvatarGenerated seed={name} className="size-6 shrink-0" aria-hidden="true" />;
}

export function BrandProfileCrumb() {
  const { brandProfiles, selectedBrandProfile, setSelectedBrandProfileId } = useWorkspace();
  const { t, language } = useI18n();
  if (brandProfiles.length === 0) return null;
  const selection = selectedBrandProfile?.id ?? ALL;
  const label = brandProfileFilterLabel(selection, brandProfiles, t);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="min-w-0 shrink gap-2 px-1.5 text-base">
          <span
            key={selection}
            className="flex shrink-0 transition duration-500 ease-out starting:scale-75 starting:opacity-0 motion-reduce:transition-none"
          >
            <ProfileFace name={selectedBrandProfile?.name ?? null} />
          </span>
          <span className="truncate sm:hidden">{label}</span>
          <span className="hidden min-w-0 overflow-hidden whitespace-nowrap sm:block">
            <MorphingText value={label} locale={language} morphDigits={false} />
          </span>
          <ChevronsUpDown className="hidden size-3.5 text-ink-3 sm:block" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" aria-label={t("Brand Profiles")}>
        <DropdownMenuRadioGroup
          value={selection}
          onValueChange={(value) => setSelectedBrandProfileId(value === ALL ? null : value)}
        >
          <DropdownMenuRadioItem value={ALL}>
            <ProfileFace name={null} />
            {t("All Brand Profiles")}
          </DropdownMenuRadioItem>
          {brandProfiles.map((profile) => (
            <DropdownMenuRadioItem key={profile.id} value={profile.id}>
              <ProfileFace name={profile.name} />
              {profile.name}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
