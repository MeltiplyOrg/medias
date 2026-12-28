import { ChevronDown, Plus, Settings2, TriangleAlert } from "lucide-react";
import { Button } from "@medias/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@medias/ui/collapsible";
import { cn } from "@medias/ui/utils";
import { PlatformIcon } from "@/components/primitives/platform-icon";
import { ProfileFace } from "@/components/workspace/profile-face";
import { useWorkspace } from "@/context/workspace.context";
import { useI18n } from "@/lib/i18n";
import { platformAccountName, platformAccountUnavailableReason } from "@/lib/platform-accounts";
import { platformDisplayName } from "@/lib/platforms";
import type { BrandProfile } from "@/types";
import { SidebarIcon, SidebarLabel, SidebarRow } from "./sidebar-row";

const CHILD_ROW = "pl-5";

interface SidebarBrandFoldersProps {
  collapsed: boolean;
  isOpen: (profileId: string) => boolean;
  onOpenChange: (profileId: string, open: boolean) => void;
  onSelect: (profileId: string | null) => void;
  onOpenChannel: (profileId: string) => void;
  onAddChannel: (profileId: string) => void;
  onManage: () => void;
}

export function SidebarBrandFolders({
  collapsed,
  isOpen,
  onOpenChange,
  onSelect,
  onOpenChannel,
  onAddChannel,
  onManage,
}: SidebarBrandFoldersProps) {
  const { brandProfiles, selectedBrandProfile, isAdmin } = useWorkspace();
  const { t } = useI18n();
  const selectedId = selectedBrandProfile?.id ?? null;

  if (brandProfiles.length === 0) {
    return (
      isAdmin && (
        <SidebarRow collapsed={collapsed} tip={t("Create Brand Profile")} onClick={onManage}>
          <SidebarIcon>
            <Plus className="size-4" aria-hidden="true" />
          </SidebarIcon>
          <SidebarLabel collapsed={collapsed}>{t("Create Brand Profile")}</SidebarLabel>
        </SidebarRow>
      )
    );
  }

  return (
    <>
      <div className="relative">
        <SidebarRow
          collapsed={collapsed}
          tip={t("All Brand Profiles")}
          aria-pressed={selectedId === null}
          onClick={() => onSelect(null)}
          className={cn(selectedId === null && "font-medium text-ink")}
        >
          <SidebarIcon>
            <ProfileFace
              name={null}
              className={cn("size-5 bg-surface", selectedId === null && "ring-2 ring-accent")}
            />
          </SidebarIcon>
          <SidebarLabel collapsed={collapsed}>{t("All Brand Profiles")}</SidebarLabel>
        </SidebarRow>
        <Button
          variant="ghost"
          size="icon"
          inert={collapsed}
          onClick={onManage}
          aria-label={t("Manage Brand Profiles")}
          title={t("Manage Brand Profiles")}
          className={cn(
            "absolute top-1/2 right-1.5 z-20 size-6 -translate-y-1/2 text-ink-3 transition-opacity motion-reduce:transition-none",
            collapsed && "opacity-0",
          )}
        >
          <Settings2 className="size-3.5" aria-hidden="true" />
        </Button>
      </div>
      {brandProfiles.map((profile) => (
        <BrandFolder
          key={profile.id}
          profile={profile}
          collapsed={collapsed}
          selected={selectedId === profile.id}
          open={isOpen(profile.id)}
          onOpenChange={(open) => onOpenChange(profile.id, open)}
          onSelect={() => onSelect(profile.id)}
          onOpenChannel={() => onOpenChannel(profile.id)}
          onAddChannel={() => onAddChannel(profile.id)}
        />
      ))}
    </>
  );
}

function FolderRow({
  name,
  collapsed,
  selected,
  open,
  needsAttention,
  onOpenChange,
  onSelect,
}: {
  name: string;
  collapsed: boolean;
  selected: boolean;
  open: boolean;
  needsAttention: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="relative">
      <SidebarRow
        collapsed={collapsed}
        tip={name}
        aria-pressed={selected}
        onClick={() => {
          if (collapsed) onSelect();
          else if (selected) onOpenChange(!open);
          else {
            onSelect();
            onOpenChange(true);
          }
        }}
        className={cn(selected && "font-medium text-ink")}
      >
        <SidebarIcon>
          <ProfileFace name={name} className={cn("size-5", selected && "ring-2 ring-accent")} />
        </SidebarIcon>
        <SidebarLabel collapsed={collapsed} className="pr-8">
          {name}
        </SidebarLabel>
        {needsAttention && !open && (
          <>
            <TriangleAlert
              aria-hidden="true"
              className={cn(
                "mr-9 size-3.5 shrink-0 text-orange transition-opacity motion-reduce:transition-none",
                collapsed && "opacity-0",
              )}
            />
            <span className="sr-only">{t("A channel needs attention")}</span>
          </>
        )}
      </SidebarRow>
      <CollapsibleTrigger>
        <Button
          variant="ghost"
          size="icon"
          inert={collapsed}
          aria-label={t("Show channels of {name}", { name })}
          className={cn(
            "absolute top-1/2 right-1.5 z-20 size-6 -translate-y-1/2 text-ink-3 transition-opacity motion-reduce:transition-none",
            collapsed && "opacity-0",
          )}
        >
          <ChevronDown
            aria-hidden="true"
            className={cn(
              "size-3 transition-transform duration-300 ease-(--ease-spring) motion-reduce:transition-none",
              !open && "-rotate-90",
            )}
          />
        </Button>
      </CollapsibleTrigger>
    </div>
  );
}

function ChannelRow({
  account,
  collapsed,
  onOpen,
}: {
  account: ReturnType<typeof useWorkspace>["integrations"][number];
  collapsed: boolean;
  onOpen: () => void;
}) {
  const { tStatus } = useI18n();
  const name = platformAccountName(account);
  const label = `${name} · ${platformDisplayName(account.platform)}`;
  const unavailable = platformAccountUnavailableReason(account) !== null;
  return (
    <SidebarRow
      collapsed={collapsed}
      tip={label}
      aria-label={unavailable ? `${label}, ${tStatus(account.connection_status)}` : label}
      onClick={onOpen}
      className={CHILD_ROW}
    >
      <SidebarIcon>
        <PlatformIcon provider={account.platform} className="size-4" />
      </SidebarIcon>
      <SidebarLabel collapsed={collapsed}>{name}</SidebarLabel>
      {unavailable && (
        <TriangleAlert
          aria-hidden="true"
          className={cn(
            "mr-2.5 size-3.5 shrink-0 text-orange transition-opacity motion-reduce:transition-none",
            collapsed && "opacity-0",
          )}
        />
      )}
    </SidebarRow>
  );
}

function BrandFolder({
  profile,
  collapsed,
  selected,
  open,
  onOpenChange,
  onSelect,
  onOpenChannel,
  onAddChannel,
}: {
  profile: BrandProfile;
  collapsed: boolean;
  selected: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: () => void;
  onOpenChannel: () => void;
  onAddChannel: () => void;
}) {
  const { integrations, channelsPending, isAdmin } = useWorkspace();
  const { t } = useI18n();
  const channels = integrations.filter((account) => account.brand_profile_id === profile.id);

  return (
    <Collapsible open={open && !collapsed} onOpenChange={onOpenChange}>
      <FolderRow
        name={profile.name}
        collapsed={collapsed}
        selected={selected}
        open={open}
        needsAttention={channels.some(
          (account) => platformAccountUnavailableReason(account) !== null,
        )}
        onOpenChange={onOpenChange}
        onSelect={onSelect}
      />
      <CollapsibleContent>
        <div className="flex flex-col gap-0.5 pt-0.5">
          {channels.map((account) => (
            <ChannelRow
              key={account.id}
              account={account}
              collapsed={collapsed}
              onOpen={onOpenChannel}
            />
          ))}
          {channels.length === 0 && isAdmin && !channelsPending && (
            <SidebarRow
              collapsed={collapsed}
              tip={t("Add account")}
              onClick={onAddChannel}
              className={cn(CHILD_ROW, "text-ink-3")}
            >
              <SidebarIcon>
                <Plus className="size-4" aria-hidden="true" />
              </SidebarIcon>
              <SidebarLabel collapsed={collapsed}>{t("Add account")}</SidebarLabel>
            </SidebarRow>
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
