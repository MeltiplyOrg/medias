import React from "react";
import { TooltipProvider } from "@medias/ui/tooltip";
import { SelectionCheckbox } from "@medias/ui/input";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@medias/ui/table";
import { useI18n } from "@/lib/i18n";
import { platformDisplayName } from "@/lib/platforms";
import { PlatformIcon } from "@/components/primitives/platform-icon";
import { ChannelAvatar } from "@/components/channels/channel-avatar";
import { brandProfileColorClass, type BrandProfile, type PlatformAccount } from "@/types";
import { cn } from "@medias/ui/utils";
import {
  ChannelCopyValues,
  ChannelHealthControl,
  ChannelSettingsAction,
  channelDisplayTitle,
} from "./channel-shared";

export interface ChannelTableEntry {
  account: PlatformAccount;
  profile: BrandProfile | null;
  displayName?: string | null;
  picture?: string | null;
  statusReason: string | null;
  isReconnecting: boolean;
  reconnectUnavailableReason?: string | null;
}

export interface ChannelTableViewProps {
  channels: ChannelTableEntry[];
  selectedIds: ReadonlySet<string>;
  allVisibleSelected: boolean;
  onToggleVisibleSelection: () => void;
  onToggleSelection: (id: string) => void;
  selectable: boolean;
  selectionDisabled?: boolean;
  onReconnect?: (account: PlatformAccount) => void;
  onDisconnect?: (account: PlatformAccount) => void;
}

export function ChannelTableView({
  channels,
  selectedIds,
  allVisibleSelected,
  onToggleVisibleSelection,
  onToggleSelection,
  selectable,
  selectionDisabled = false,
  onReconnect,
  onDisconnect,
}: ChannelTableViewProps): React.ReactElement {
  const { t } = useI18n();
  return (
    <TooltipProvider>
      <div className="bg-surface">
        <Table variant="directory" className="md:min-w-220" aria-label={t("Connected accounts")}>
          <colgroup>
            <col className="w-12" />
            <col />
            <col className="hidden md:table-column md:w-30" />
            <col className="hidden md:table-column md:w-42.5" />
            <col className="w-16 md:w-42.5" />
            <col className="w-14" />
          </colgroup>
          <TableHeader>
            <TableRow>
              {selectable ? (
                <TableHead className="pointer-coarse:h-11">
                  <SelectionCheckbox
                    checked={allVisibleSelected}
                    disabled={selectionDisabled || channels.length === 0}
                    label={t("Select all visible channels")}
                    onChange={onToggleVisibleSelection}
                  />
                </TableHead>
              ) : (
                <TableCell />
              )}
              <TableHead>{t("Channel")}</TableHead>
              <TableHead className="hidden md:table-cell">{t("Platform")}</TableHead>
              <TableHead className="hidden md:table-cell">{t("Brand Profile")}</TableHead>
              <TableHead>
                <span className="sr-only md:not-sr-only">{t("Connection")}</span>
              </TableHead>
              <TableHead>
                <span className="sr-only">{t("Actions")}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {channels.map((entry) => {
              const { account } = entry;
              const selected = selectedIds.has(account.id);
              const channelName = channelDisplayTitle(account, entry.displayName);
              return (
                <TableRow
                  key={account.id}
                  data-testid={`channel-row-${account.id}`}
                  data-selected={selected || undefined}
                >
                  <TableCell>
                    {selectable && (
                      <SelectionCheckbox
                        checked={selected}
                        disabled={selectionDisabled}
                        label={t("Select channel")}
                        onChange={() => onToggleSelection(account.id)}
                      />
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="flex min-w-0 items-center gap-2.5">
                      <ChannelAvatar
                        provider={account.platform}
                        channelName={channelName}
                        picture={entry.picture ?? account.avatar_url}
                      />
                      <div className="min-w-0">
                        <div
                          className="truncate text-(length:--font-size-ui) font-medium text-ink"
                          title={channelName}
                        >
                          {channelName}
                        </div>
                        <ChannelCopyValues account={account} />
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    <span className="flex items-center gap-1.5">
                      <PlatformIcon provider={account.platform} className="size-3.5" />
                      {platformDisplayName(account.platform)}
                    </span>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span
                        className={cn(
                          "size-2 shrink-0 rounded-chip",
                          entry.profile ? brandProfileColorClass(entry.profile.color) : "bg-line",
                        )}
                        aria-hidden="true"
                      />
                      <span className="truncate">
                        {entry.profile?.name ?? t("Unknown profile")}
                      </span>
                    </span>
                  </TableCell>
                  <TableCell>
                    <ChannelHealthControl
                      account={account}
                      statusReason={entry.statusReason}
                      isReconnecting={entry.isReconnecting}
                      reconnectUnavailableReason={entry.reconnectUnavailableReason}
                      onReconnect={onReconnect}
                    />
                  </TableCell>
                  <TableCell>
                    <ChannelSettingsAction
                      account={account}
                      profile={entry.profile}
                      channelName={channelName}
                      onDisconnect={onDisconnect}
                    />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </TooltipProvider>
  );
}
