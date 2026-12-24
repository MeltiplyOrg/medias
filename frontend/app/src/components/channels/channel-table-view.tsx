import React from "react";
import { TooltipProvider } from "@medias/ui/tooltip";
import { SelectionCheckbox } from "@medias/ui/input";
import { Table, TableHeader, TableRow, TableHead, TableCell } from "@medias/ui/table";
import { CardCell, CardRow, CardTableBody } from "@/components/analytics/card-table";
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

function ChannelTableHeader({
  selectable,
  checked,
  disabled,
  onToggle,
}: {
  selectable: boolean;
  checked: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  const { t } = useI18n();
  return (
    <TableHeader className="@max-4xl:block">
      <TableRow className="@max-4xl:flex @max-4xl:items-center @max-4xl:gap-2">
        {selectable ? (
          <TableHead className="pointer-coarse:h-11 @max-4xl:flex @max-4xl:items-center @max-4xl:border-0 @max-4xl:px-3 @max-4xl:first:pl-3">
            <SelectionCheckbox
              checked={checked}
              disabled={disabled}
              label={t("Select all visible channels")}
              onChange={onToggle}
            />
          </TableHead>
        ) : (
          <TableCell className="@max-4xl:hidden" />
        )}
        <TableHead className="@max-4xl:flex @max-4xl:items-center @max-4xl:border-0 @max-4xl:px-0">
          {t("Channel")}
        </TableHead>
        <TableHead className="@max-4xl:hidden">{t("Platform")}</TableHead>
        <TableHead className="@max-4xl:hidden">{t("Brand Profile")}</TableHead>
        <TableHead className="@max-4xl:hidden">{t("Connection")}</TableHead>
        <TableHead className="@max-4xl:hidden">
          <span className="sr-only">{t("Actions")}</span>
        </TableHead>
      </TableRow>
    </TableHeader>
  );
}

function ChannelRow({
  entry,
  selected,
  selectable,
  selectionDisabled,
  onToggleSelection,
  onReconnect,
  onDisconnect,
}: {
  entry: ChannelTableEntry;
  selected: boolean;
  selectable: boolean;
  selectionDisabled: boolean;
} & Pick<ChannelTableViewProps, "onToggleSelection" | "onReconnect" | "onDisconnect">) {
  const { t } = useI18n();
  const { account } = entry;
  const channelName = channelDisplayTitle(account, entry.displayName);
  return (
    <CardRow
      data-testid={`channel-row-${account.id}`}
      data-selected={selected || undefined}
      className="@max-4xl:gap-x-1"
    >
      <CardCell className="@max-4xl:col-span-2 @max-4xl:row-start-1">
        {selectable && (
          <SelectionCheckbox
            checked={selected}
            disabled={selectionDisabled}
            label={t("Select channel")}
            onChange={() => onToggleSelection(account.id)}
          />
        )}
      </CardCell>
      <CardCell className="@max-4xl:col-span-8 @max-4xl:row-start-1">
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
      </CardCell>
      <CardCell className="@max-4xl:col-span-4 @max-4xl:col-start-3">
        <span className="flex items-center gap-1.5">
          <PlatformIcon provider={account.platform} className="size-3.5 @max-4xl:hidden" />
          {platformDisplayName(account.platform)}
        </span>
      </CardCell>
      <CardCell className="@max-4xl:col-span-6">
        <span className="flex min-w-0 items-center gap-1.5">
          <span
            className={cn(
              "size-2 shrink-0 rounded-chip",
              entry.profile ? brandProfileColorClass(entry.profile.color) : "bg-line",
            )}
            aria-hidden="true"
          />
          <span className="truncate">{entry.profile?.name ?? t("Unknown profile")}</span>
        </span>
      </CardCell>
      <CardCell className="@max-4xl:col-span-10 @max-4xl:col-start-3">
        <ChannelHealthControl
          account={account}
          statusReason={entry.statusReason}
          isReconnecting={entry.isReconnecting}
          reconnectUnavailableReason={entry.reconnectUnavailableReason}
          onReconnect={onReconnect}
        />
      </CardCell>
      <CardCell className="@max-4xl:col-span-2 @max-4xl:col-start-11 @max-4xl:row-start-1 @max-4xl:justify-self-end">
        <ChannelSettingsAction
          account={account}
          profile={entry.profile}
          channelName={channelName}
          onDisconnect={onDisconnect}
        />
      </CardCell>
    </CardRow>
  );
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
      <div className="@container bg-surface">
        <Table variant="directory" className="@max-4xl:block" aria-label={t("Connected accounts")}>
          <colgroup className="@max-4xl:hidden">
            <col className="w-12" />
            <col />
            <col className="w-30" />
            <col className="w-42.5" />
            <col className="w-42.5" />
            <col className="w-14" />
          </colgroup>
          <ChannelTableHeader
            selectable={selectable}
            checked={allVisibleSelected}
            disabled={selectionDisabled || channels.length === 0}
            onToggle={onToggleVisibleSelection}
          />
          <CardTableBody className="@max-4xl:p-0">
            {channels.map((entry) => (
              <ChannelRow
                key={entry.account.id}
                entry={entry}
                selected={selectedIds.has(entry.account.id)}
                selectable={selectable}
                selectionDisabled={selectionDisabled}
                onToggleSelection={onToggleSelection}
                onReconnect={onReconnect}
                onDisconnect={onDisconnect}
              />
            ))}
          </CardTableBody>
        </Table>
      </div>
    </TooltipProvider>
  );
}
