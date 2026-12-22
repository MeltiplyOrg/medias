import { Link } from "@tanstack/react-router";

import { errorMessage } from "@medias/domain";
import { Alert } from "@medias/ui/alert";
import { Button } from "@medias/ui/button";
import { Field, FieldList, SectionCard } from "@medias/ui/section-card";

import { useWorkspace } from "@/context/workspace.context";
import { formatStorage } from "@/lib/format-storage";
import { useI18n } from "@/lib/i18n";
import {
  useCreateBillingCheckout,
  useCreateBillingCustomerPortal,
  useWorkspaceEntitlements,
} from "@/lib/queries";
import type { WorkspaceEntitlements } from "@/types";

type BillingPlanTier = "pro" | "team";

function planRank(planTier: WorkspaceEntitlements["plan_tier"]): number {
  switch (planTier) {
    case "enterprise":
      return 4;
    case "team":
      return 3;
    case "pro":
      return 2;
    case "free":
    case "trial":
      return 1;
  }
}

function BillingActions({
  busy,
  data,
  onCheckout,
  onPortal,
}: {
  busy: boolean;
  data: WorkspaceEntitlements;
  onCheckout: (planTier: BillingPlanTier) => void;
  onPortal: () => void;
}) {
  const { t } = useI18n();
  const rank = planRank(data.plan_tier);
  return (
    <>
      <p className="mr-auto text-xs text-ink-3">{t("Prices are shown during checkout.")}</p>
      {data.billing.polar_customer_id ? (
        <Button disabled={busy} onClick={onPortal} type="button" variant="outline">
          {t("Manage subscription")}
        </Button>
      ) : null}
      {rank < 2 ? (
        <Button disabled={busy} onClick={() => onCheckout("pro")} type="button">
          {t("Upgrade to Pro")}
        </Button>
      ) : null}
      {rank < 3 ? (
        <Button disabled={busy} onClick={() => onCheckout("team")} type="button">
          {t("Upgrade to Team")}
        </Button>
      ) : null}
    </>
  );
}

function useBillingRows(data: WorkspaceEntitlements) {
  const { t, language } = useI18n();
  const planLabels: Record<WorkspaceEntitlements["plan_tier"], string> = {
    enterprise: t("Enterprise"),
    free: t("Free"),
    pro: t("Pro"),
    team: t("Team"),
    trial: t("Trial"),
  };
  const statusLabels: Record<WorkspaceEntitlements["subscription_status"], string> = {
    active: t("Active"),
    canceled: t("Canceled"),
    none: t("No subscription"),
    past_due: t("Past due"),
    paused: t("Paused"),
    trialing: t("Trialing"),
  };
  const rows = [
    { label: t("Plan tier"), value: planLabels[data.plan_tier] },
    { label: t("Status"), value: statusLabels[data.subscription_status] },
    {
      label: t("Connected accounts"),
      value: `${data.usage.connected_accounts} / ${data.limits.connected_accounts}`,
    },
    {
      label: t("Daily publishes today"),
      value: `${data.usage.daily_publishes_today} / ${data.limits.daily_publishes}`,
    },
    {
      label: t("Storage used"),
      value: `${formatStorage(data.usage.storage_bytes)} / ${formatStorage(data.limits.storage_bytes)}`,
    },
  ];
  if (data.billing.current_period_end) {
    rows.push({
      label: t("Current period ends"),
      value: new Date(data.billing.current_period_end).toLocaleString(language),
    });
  }
  return rows;
}

function BillingSectionView({
  busy,
  data,
  embedded,
  error,
  isAdmin,
  onCheckout,
  onPortal,
}: {
  busy: boolean;
  data: WorkspaceEntitlements;
  embedded: boolean;
  error: string | null;
  isAdmin: boolean;
  onCheckout: (planTier: BillingPlanTier) => void;
  onPortal: () => void;
}) {
  const { t } = useI18n();
  const rows = useBillingRows(data);
  return (
    <>
      {embedded ? null : <h1 className="sr-only">{t("Billing")}</h1>}
      <SectionCard
        aria-label={t("Billing")}
        title={t("Plan")}
        description={isAdmin ? undefined : t("Only workspace admins can change the plan.")}
        footer={
          isAdmin ? (
            <BillingActions busy={busy} data={data} onCheckout={onCheckout} onPortal={onPortal} />
          ) : undefined
        }
      >
        {error ? <Alert variant="destructive">{error}</Alert> : null}
        <FieldList>
          {rows.map((row) => (
            <Field key={row.label} label={row.label}>
              {row.value}
            </Field>
          ))}
        </FieldList>
        {data.billing.cancel_at_period_end ? (
          <p className="text-sm text-ink-2">
            {t("This subscription is set to cancel at the end of the current period.")}
          </p>
        ) : null}
      </SectionCard>
    </>
  );
}

export function BillingSettingsSection({ embedded = false }: { embedded?: boolean }) {
  const { t } = useI18n();
  const { isAdmin, sessionScope, workspaces } = useWorkspace();
  const scope = sessionScope.workspaceId
    ? sessionScope
    : { ...sessionScope, workspaceId: workspaces[0]?.id ?? null };
  const workspaceId = scope.workspaceId;
  const query = useWorkspaceEntitlements(scope);
  const checkout = useCreateBillingCheckout(scope);
  const portal = useCreateBillingCustomerPortal(scope);

  if (workspaceId === null) return null;
  if (query.isPending) return <p className="text-sm text-ink-2">{t("Loading…")}</p>;
  if (query.isError) {
    return (
      <Alert variant="destructive">
        {errorMessage(query.error, t("Billing could not be loaded."))}
      </Alert>
    );
  }
  const data = query.data;
  if (!data || !data.billing.configured) {
    return (
      <>
        {embedded ? null : <h1 className="sr-only">{t("Billing")}</h1>}
        <SectionCard
          aria-label={t("Billing")}
          title={t("Plan")}
          description={t("Billing is not configured for this installation.")}
          footer={
            embedded ? undefined : (
              <Button asChild variant="outline">
                <Link to="/settings">{t("Back to Settings")}</Link>
              </Button>
            )
          }
        />
      </>
    );
  }

  const mutationError = checkout.error ?? portal.error;
  return (
    <BillingSectionView
      busy={checkout.isPending || portal.isPending}
      data={data}
      embedded={embedded}
      error={mutationError ? errorMessage(mutationError, t("Billing could not be loaded.")) : null}
      isAdmin={isAdmin}
      onCheckout={(planTier) =>
        checkout.mutate(
          { planTier, workspaceId },
          { onSuccess: (result) => window.location.assign(result.checkout_url) },
        )
      }
      onPortal={() =>
        portal.mutate(workspaceId, {
          onSuccess: (result) => window.location.assign(result.customer_portal_url),
        })
      }
    />
  );
}
