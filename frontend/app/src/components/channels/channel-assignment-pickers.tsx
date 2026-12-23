import type { ReactNode } from "react";
import { AlertCircle, Check } from "lucide-react";
import { errorMessage } from "@medias/domain";
import { Alert } from "@medias/ui/alert";
import { AvatarGenerated } from "@medias/ui/avatar";
import { Badge } from "@medias/ui/badge";
import { Input } from "@medias/ui/input";
import { MeasuredSkeleton } from "@medias/ui/measured-skeleton";
import { cn } from "@medias/ui/utils";
import { ChannelIdentityLines } from "@/components/channels/channel-identity-lines";
import { formatUsername } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { brandProfileColorClass, type BrandProfile, type OAuthSelectionAccount } from "@/types";

function ChoiceRow({
  name,
  value,
  checked,
  disabled,
  onSelect,
  children,
}: {
  name: string;
  value: string;
  checked: boolean;
  disabled?: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <label
      className={cn(
        "group flex min-h-14 cursor-pointer items-center justify-between gap-3 rounded-card border p-3 text-left transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2",
        checked ? "border-line-strong bg-hover" : "border-line-soft hover:bg-hover",
      )}
    >
      <Input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        disabled={disabled}
        onChange={onSelect}
        className="sr-only"
      />
      <div className="flex min-w-0 items-center gap-3">{children}</div>
      <span
        className={cn(
          "flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors",
          checked
            ? "border-ink bg-ink text-surface"
            : "border-line bg-page group-hover:border-ink-2",
        )}
        aria-hidden="true"
      >
        {checked && <Check className="size-3" />}
      </span>
    </label>
  );
}

function PickerHeading({
  title,
  description,
  badge,
}: {
  title: string;
  description: string;
  badge?: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0 space-y-1">
        <h2 className="text-base font-semibold text-ink">{title}</h2>
        <p className="text-xs leading-relaxed text-ink-2">{description}</p>
      </div>
      {badge}
    </div>
  );
}

function ChoiceList({
  legend,
  disabled,
  children,
}: {
  legend: string;
  disabled: boolean;
  children: React.ReactNode;
}) {
  return (
    <fieldset
      disabled={disabled}
      data-lenis-prevent
      className="-m-1 max-h-64 min-w-0 space-y-2 overflow-y-auto overscroll-contain p-1"
    >
      <legend className="sr-only">{legend}</legend>
      {children}
    </fieldset>
  );
}

function AccountSkeleton() {
  const { t } = useI18n();
  return (
    <MeasuredSkeleton
      label={t("Loading authorized accounts…")}
      sample={
        <div className="flex items-center gap-3 rounded-card border border-line-soft p-3">
          <span className="size-10 shrink-0 rounded-full bg-muted" />
          <div className="flex-1 space-y-2">
            <span className="block h-4 w-3/4 rounded-chip bg-muted" />
            <span className="block h-3 w-1/2 rounded-chip bg-muted" />
          </div>
        </div>
      }
    />
  );
}

function AccountError({ error, unavailable }: { error: Error; unavailable: boolean }) {
  const { t } = useI18n();
  return (
    <Alert variant="destructive">
      <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
      <div className="space-y-1">
        <p className="font-semibold">{t("Unable to load authorized accounts")}</p>
        <p className="text-xs">
          {unavailable
            ? t(
                "The connection setup expired or is no longer available. Start connecting the Channel again.",
              )
            : errorMessage(error, t("The assignment ticket has expired or could not be found."))}
        </p>
      </div>
    </Alert>
  );
}

function AccountChoices({
  selectionId,
  accounts,
  selectedId,
  disabled,
  onSelect,
}: {
  selectionId: string;
  accounts: readonly OAuthSelectionAccount[];
  selectedId: string | null;
  disabled: boolean;
  onSelect: (id: string) => void;
}) {
  const { t } = useI18n();
  return (
    <ChoiceList legend={t("Choose an account")} disabled={disabled}>
      {accounts.map((account) => (
        <ChoiceRow
          key={account.id}
          name={`channel-account-${selectionId}`}
          value={account.id}
          checked={selectedId === account.id}
          onSelect={() => onSelect(account.id)}
        >
          <AvatarGenerated
            seed={account.display_name ?? account.username ?? account.id}
            imageSrc={account.avatar_url}
            label={account.display_name ?? account.username ?? ""}
            className="size-10 shrink-0 border border-line"
          />
          <ChannelIdentityLines
            inlineMetadata
            name={account.display_name ?? t("Unnamed account")}
            usernameLabel={formatUsername(account.username) ?? undefined}
            idLabel={t("ID: {id}", { id: account.id })}
          />
        </ChoiceRow>
      ))}
    </ChoiceList>
  );
}

export function AccountPicker({
  selectionId,
  accounts,
  platformName,
  selectedId,
  loading,
  error,
  unavailable,
  disabled,
  onSelect,
}: {
  selectionId: string;
  accounts: readonly OAuthSelectionAccount[];
  platformName: string | null;
  selectedId: string | null;
  loading: boolean;
  error: Error | null;
  unavailable: boolean;
  disabled: boolean;
  onSelect: (id: string) => void;
}) {
  const { t } = useI18n();
  const several = accounts.length > 1;
  return (
    <div className="space-y-3">
      <PickerHeading
        title={several ? t("Choose an account") : t("Authorized account")}
        description={
          several
            ? t("Select the account to connect.")
            : platformName
              ? t("The account authorized with {platform}.", { platform: platformName })
              : t("The provider authorized this account.")
        }
        badge={
          several ? (
            <Badge variant="secondary" className="shrink-0">
              {t("{count} accounts", { count: accounts.length })}
            </Badge>
          ) : null
        }
      />
      {loading ? (
        <AccountSkeleton />
      ) : error ? (
        <AccountError error={error} unavailable={unavailable} />
      ) : accounts.length === 0 ? (
        <div className="rounded-card border border-line-soft bg-page p-4 text-center">
          <p className="text-sm font-semibold text-ink">{t("No eligible accounts found")}</p>
          <p className="mt-1 text-xs text-ink-2">
            {t(
              "The provider authorized without a publishable account. Check its permissions and try connecting again.",
            )}
          </p>
        </div>
      ) : (
        <AccountChoices
          selectionId={selectionId}
          accounts={accounts}
          selectedId={selectedId}
          disabled={disabled}
          onSelect={onSelect}
        />
      )}
    </div>
  );
}

function ProfileSkeleton() {
  const { t } = useI18n();
  return (
    <MeasuredSkeleton
      label={t("Loading Brand Profiles…")}
      sample={
        <div className="space-y-2">
          {[0, 1].map((key) => (
            <div
              key={key}
              className="flex h-14 items-center gap-3 rounded-card border border-line-soft px-3"
            >
              <span className="size-2.5 rounded-full bg-muted" />
              <span className="h-3.5 w-40 max-w-full rounded-chip bg-muted" />
            </div>
          ))}
        </div>
      }
    />
  );
}

function ProfileChoices({
  selectionId,
  profiles,
  selectedId,
  disabled,
  canReconnect,
  onSelect,
}: {
  selectionId: string;
  profiles: readonly BrandProfile[];
  selectedId: string | null;
  disabled: boolean;
  canReconnect: (profileId: string) => boolean;
  onSelect: (id: string) => void;
}) {
  const { t } = useI18n();
  return (
    <ChoiceList legend={t("Brand Profile")} disabled={disabled}>
      {profiles.map((profile) => (
        <ChoiceRow
          key={profile.id}
          name={`channel-profile-${selectionId}`}
          value={profile.id}
          checked={selectedId === profile.id}
          disabled={disabled}
          onSelect={() => onSelect(profile.id)}
        >
          <span
            className={cn(
              "size-2.5 shrink-0 rounded-full border border-line shadow-hairline",
              brandProfileColorClass(profile.color),
            )}
            aria-hidden="true"
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-ink">{profile.name}</p>
            {canReconnect(profile.id) ? (
              <p className="text-xs text-ink-3">{t("Reconnect this Channel")}</p>
            ) : null}
          </div>
        </ChoiceRow>
      ))}
    </ChoiceList>
  );
}

export function ProfilePicker({
  selectionId,
  brandProfiles,
  eligibleProfiles,
  platformName,
  selectedId,
  loading,
  disabled,
  canReconnect,
  onSelect,
}: {
  selectionId: string;
  brandProfiles: readonly BrandProfile[];
  eligibleProfiles: readonly BrandProfile[];
  platformName: string | null;
  selectedId: string | null;
  loading: boolean;
  disabled: boolean;
  canReconnect: (profileId: string) => boolean;
  onSelect: (id: string) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="space-y-3">
      <PickerHeading
        title={t("Brand Profile")}
        description={
          platformName
            ? t(
                "Each Brand Profile can hold one {platform} Channel. A Profile that already owns a different one is unavailable.",
                { platform: platformName },
              )
            : t(
                "Each Brand Profile can hold one Channel. A Profile that already owns a different one is unavailable.",
              )
        }
      />
      {!loading && brandProfiles.length > 0 && eligibleProfiles.length === 0 ? (
        <Alert variant="destructive">
          <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
          <p className="text-xs">
            {t(
              "Every Brand Profile already has a {platform} Channel. Disconnect one or create another Brand Profile.",
              { platform: platformName ?? t("Channel") },
            )}
          </p>
        </Alert>
      ) : null}
      {loading ? (
        <ProfileSkeleton />
      ) : brandProfiles.length === 0 ? (
        <Alert variant="destructive">
          <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
          <p className="text-xs">{t("Create a Brand Profile before assigning this Channel.")}</p>
        </Alert>
      ) : eligibleProfiles.length === 0 ? null : (
        <ProfileChoices
          selectionId={selectionId}
          profiles={eligibleProfiles}
          selectedId={selectedId}
          disabled={disabled}
          canReconnect={canReconnect}
          onSelect={onSelect}
        />
      )}
    </div>
  );
}
