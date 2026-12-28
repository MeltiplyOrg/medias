import { Ban } from "lucide-react";
import { Button } from "@medias/ui/button";
import { StatusPill, type StatusPillTone } from "@medias/ui/status-pill";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@medias/ui/table";
import { cn } from "@medias/ui/utils";
import type { components } from "@medias/contracts/schema";

import { useParentLayout } from "@/hooks/use-parent-layout";
import { useI18n } from "@/lib/i18n";
import { usePermissionLabel } from "./create-api-key";

export type KeyInfo = components["schemas"]["ApiKeyMetadata"];
type Layout = "full" | "compact" | "stacked";

const FULL_FROM = 800;
const COMPACT_FROM = 560;
const TONES: Record<KeyInfo["state"], StatusPillTone> = {
  active: "green",
  expired: "neutral",
  revoked: "red",
};

function keyTableLayout(width: number): Layout {
  if (width === 0 || width >= FULL_FROM) return "full";
  return width >= COMPACT_FROM ? "compact" : "stacked";
}

function keyPrefix(id: string): string {
  return `mlt_key_${id.slice(0, 8)}…`;
}

function Permissions({ item }: { item: KeyInfo }) {
  const { t } = useI18n();
  const label = usePermissionLabel();
  const effective = new Set(item.effective_permissions);
  const granted = item.permissions.map(label).join(", ");
  const reduced =
    item.state === "active" && item.permissions.some((permission) => !effective.has(permission));
  return (
    <div className="min-w-0 text-xs text-ink-2">
      <p className="line-clamp-2" title={granted}>
        {granted}
      </p>
      {reduced && (
        <p className="line-clamp-2 text-orange">
          {t("Effective permissions")}: {item.effective_permissions.map(label).join(", ") || "—"}
        </p>
      )}
    </div>
  );
}

function KeyRow({
  item,
  layout,
  onRevoke,
}: {
  item: KeyInfo;
  layout: Layout;
  onRevoke: (key: KeyInfo) => void;
}) {
  const { t, language } = useI18n();
  const state = { active: t("Active"), expired: t("Expired"), revoked: t("Revoked") };
  const date = new Intl.DateTimeFormat(language, { dateStyle: "medium" });
  const stamp = (value: string) => (
    <time
      dateTime={value}
      title={new Date(value).toLocaleString(language)}
      className="whitespace-nowrap text-xs tabular-nums text-ink-2"
    >
      {date.format(new Date(value))}
    </time>
  );
  const status = (
    <StatusPill tone={TONES[item.state]} variant="plain">
      {state[item.state]}
    </StatusPill>
  );
  return (
    <TableRow>
      <TableCell className="py-3 pl-4 sm:pl-6">
        <p
          className={cn(
            "truncate text-sm font-medium",
            item.state === "active" ? "text-ink" : "text-ink-3",
          )}
          title={item.name}
        >
          {item.name}
        </p>
        <code className="block truncate text-xs text-ink-3" title={item.id}>
          {keyPrefix(item.id)}
        </code>
        {layout !== "full" && <Permissions item={item} />}
        {layout === "stacked" && (
          <p className="mt-1 flex flex-wrap items-center gap-x-3 text-xs text-ink-3">
            {status}
            <span>
              {t("Expires")} {stamp(item.expires_at)}
            </span>
          </p>
        )}
      </TableCell>
      {layout === "full" && (
        <TableCell className="py-3">
          <Permissions item={item} />
        </TableCell>
      )}
      {layout !== "stacked" && <TableCell className="py-3">{status}</TableCell>}
      {layout === "full" && <TableCell className="py-3">{stamp(item.created_at)}</TableCell>}
      {layout !== "stacked" && <TableCell className="py-3">{stamp(item.expires_at)}</TableCell>}
      <TableCell className="py-3 pr-4 text-right sm:pr-6">
        {item.state === "active" && (
          <Button
            type="button"
            variant="danger"
            size="icon"
            className="size-8 pointer-coarse:size-11"
            aria-label={t("Revoke key")}
            title={t("Revoke key")}
            onClick={() => onRevoke(item)}
          >
            <Ban className="size-4" aria-hidden="true" />
          </Button>
        )}
      </TableCell>
    </TableRow>
  );
}

export function ApiKeysTable({
  items,
  onRevoke,
}: {
  items: readonly KeyInfo[];
  onRevoke: (key: KeyInfo) => void;
}) {
  const { t } = useI18n();
  const [frameRef, layout] = useParentLayout(keyTableLayout);
  return (
    <Table ref={frameRef} aria-label={t("API keys")}>
      <colgroup>
        <col />
        {layout === "full" && <col className="w-72" />}
        {layout !== "stacked" && <col className="w-24" />}
        {layout === "full" && <col className="w-32" />}
        {layout !== "stacked" && <col className="w-32" />}
        <col className="w-18 sm:w-20" />
      </colgroup>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead>{t("Name")}</TableHead>
          {layout === "full" && <TableHead>{t("Permissions")}</TableHead>}
          {layout !== "stacked" && <TableHead>{t("Status")}</TableHead>}
          {layout === "full" && <TableHead>{t("Created")}</TableHead>}
          {layout !== "stacked" && <TableHead>{t("Expires")}</TableHead>}
          <TableHead>
            <span className="sr-only">{t("Actions")}</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((item) => (
          <KeyRow key={item.id} item={item} layout={layout} onRevoke={onRevoke} />
        ))}
      </TableBody>
    </Table>
  );
}
