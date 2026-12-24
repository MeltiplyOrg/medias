import { errorMessage } from "@medias/domain";
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import React, { useState } from "react";

import { Alert } from "@medias/ui/alert";
import { Button } from "@medias/ui/button";
import { Input } from "@medias/ui/input";
import { Field, FieldList, SectionCard, SettingList, SettingRow } from "@medias/ui/section-card";
import { StatusPill } from "@medias/ui/status-pill";

import { NotFoundPage } from "@/components/layout/not-found";
import { planTierLabel, workspaceRoleLabel } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { getPublicEnv, isOperatorHostName } from "@/lib/env";
import {
  banOperatorUser,
  impersonateOperatorUser,
  inspectOperatorUser,
  searchOperatorUsers,
  searchOperatorWorkspaces,
  unbanOperatorUser,
  type OperatorUserDetail,
  type OperatorUserSearchResponse,
  type OperatorWorkspaceSearchResponse,
} from "@/lib/operator-api";

import { OperatorAuditSection } from "./operator-audit-section";
import { OperatorPage, ReasonAction } from "./operator-shared";

export function OperatorHostGate({
  children,
  hostname,
}: {
  children: React.ReactNode;
  hostname?: string;
}) {
  const host = hostname ?? globalThis.location?.hostname ?? "";
  if (!isOperatorHostName(host, getPublicEnv().OPERATOR_HOSTNAME)) return <NotFoundPage />;
  return <>{children}</>;
}

export { OperatorWorkspaceDetailPage } from "./operator-workspace-detail";

function ResultsStatus({ query, empty }: { query: UseQueryResult<unknown>; empty: boolean }) {
  const { t } = useI18n();
  if (query.isPending) return <p className="text-sm text-ink-3">{t("Loading…")}</p>;
  if (query.isError) return <Alert variant="destructive">{errorMessage(query.error, "")}</Alert>;
  if (empty) return <p className="text-sm text-ink-3">{t("No results found.")}</p>;
  return null;
}

function WorkspaceLink({ id, name }: { id: string; name: string }) {
  return (
    <Link
      className="text-primary hover:underline"
      params={{ workspaceId: id }}
      to="/operator/workspaces/$workspaceId"
    >
      {name}
    </Link>
  );
}

function UserResultsSection({ query }: { query: UseQueryResult<OperatorUserSearchResponse> }) {
  const { t, tStatus } = useI18n();
  const users = query.data?.users ?? [];
  return (
    <SectionCard aria-label={t("Users")} title={t("Users")}>
      <ResultsStatus query={query} empty={users.length === 0} />
      {users.length > 0 && (
        <SettingList>
          {users.map((user) => (
            <SettingRow
              key={user.id}
              label={
                <Link
                  className="text-primary hover:underline"
                  params={{ userId: user.id }}
                  to="/operator/users/$userId"
                >
                  {user.display_name ?? user.email}
                </Link>
              }
              description={user.email}
              control={<StatusPill tone="neutral">{tStatus(user.status)}</StatusPill>}
            />
          ))}
        </SettingList>
      )}
    </SectionCard>
  );
}

function WorkspaceResultsSection({
  query,
}: {
  query: UseQueryResult<OperatorWorkspaceSearchResponse>;
}) {
  const { t, tStatus } = useI18n();
  const workspaces = query.data?.workspaces ?? [];
  return (
    <SectionCard aria-label={t("Workspaces")} title={t("Workspaces")}>
      <ResultsStatus query={query} empty={workspaces.length === 0} />
      {workspaces.length > 0 && (
        <SettingList>
          {workspaces.map((workspace) => (
            <SettingRow
              key={workspace.id}
              label={<WorkspaceLink id={workspace.id} name={workspace.name} />}
              description={`${workspace.slug} · ${planTierLabel(t, workspace.plan_tier)}`}
              control={<StatusPill tone="neutral">{tStatus(workspace.status)}</StatusPill>}
            />
          ))}
        </SettingList>
      )}
    </SectionCard>
  );
}

function UserWorkspacesSection({ user }: { user: OperatorUserDetail }) {
  const { t } = useI18n();
  return (
    <SectionCard aria-label={t("Workspaces")} title={t("Workspaces")}>
      <SettingList>
        {user.workspaces.map((workspace) => (
          <SettingRow
            key={workspace.id}
            label={<WorkspaceLink id={workspace.id} name={workspace.name} />}
            description={`${workspace.slug} · ${workspaceRoleLabel(t, workspace.role)} · ${planTierLabel(t, workspace.plan_tier)}`}
            control={
              <StatusPill tone={workspace.publishing_frozen ? "orange" : "neutral"}>
                {workspace.publishing_frozen ? t("Publishing frozen") : t("Active")}
              </StatusPill>
            }
          />
        ))}
      </SettingList>
    </SectionCard>
  );
}

export function OperatorSearchPage() {
  const { t } = useI18n();
  const [draft, setDraft] = useState("");
  const [submitted, setSubmitted] = useState("");
  const usersQuery = useQuery({
    enabled: submitted.length > 0,
    queryFn: ({ signal }) => searchOperatorUsers({ q: submitted }, signal),
    queryKey: ["operator", "user-search", submitted],
  });
  const workspacesQuery = useQuery({
    enabled: submitted.length > 0,
    queryFn: ({ signal }) => searchOperatorWorkspaces({ q: submitted }, signal),
    queryKey: ["operator", "workspace-search", submitted],
  });

  return (
    <OperatorPage title={t("Operator Console")}>
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          setSubmitted(draft.trim());
        }}
      >
        <Input
          aria-label={t("Search by email, ID, or social handle.")}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={t("Search by email, ID, or social handle.")}
          value={draft}
        />
        <Button type="submit">{t("Search")}</Button>
      </form>
      {submitted.length > 0 ? (
        <>
          <UserResultsSection query={usersQuery} />
          <WorkspaceResultsSection query={workspacesQuery} />
        </>
      ) : null}
    </OperatorPage>
  );
}

function UserActionsSection({
  banned,
  onDone,
  userId,
}: {
  banned: boolean;
  onDone: () => Promise<void>;
  userId: string;
}) {
  const { t } = useI18n();
  const banMutation = useMutation({
    mutationFn: (reason: string) => banOperatorUser(userId, reason),
    onSuccess: onDone,
  });
  const unbanMutation = useMutation({
    mutationFn: (reason: string) => unbanOperatorUser(userId, reason),
    onSuccess: onDone,
  });
  const impersonateMutation = useMutation({
    mutationFn: (reason: string) => impersonateOperatorUser(userId, reason),
    onSuccess: ({ handoff_url: handoffUrl }) => {
      // Same tab, so Exit lands the operator back here.
      if (handoffUrl) window.location.assign(handoffUrl);
    },
  });
  const error = banMutation.error ?? unbanMutation.error ?? impersonateMutation.error;

  return (
    <SectionCard aria-label={t("Operator actions")} title={t("Operator actions")}>
      {error ? <Alert variant="destructive">{errorMessage(error, "")}</Alert> : null}
      {banned ? (
        <ReasonAction
          busy={unbanMutation.isPending}
          label={t("Unban user")}
          onConfirm={(reason) => unbanMutation.mutate(reason)}
        />
      ) : (
        <>
          <ReasonAction
            busy={banMutation.isPending}
            label={t("Ban user")}
            danger
            onConfirm={(reason) => banMutation.mutate(reason)}
          />
          <ReasonAction
            busy={impersonateMutation.isPending}
            label={t("View as user")}
            onConfirm={(reason) => impersonateMutation.mutate(reason)}
          />
        </>
      )}
    </SectionCard>
  );
}

export function OperatorUserDetailPage({ userId }: { userId: string }) {
  const { t, tStatus } = useI18n();
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<string | null>(null);
  const detailQuery = useQuery({
    queryFn: ({ signal }) => inspectOperatorUser(userId, signal),
    queryKey: ["operator", "user", userId],
  });
  const invalidateUser = async () => {
    setFeedback(t("Done"));
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["operator", "user", userId] }),
      queryClient.invalidateQueries({ queryKey: ["operator", "audit"] }),
    ]);
  };
  if (detailQuery.isPending || detailQuery.isError) {
    return (
      <OperatorPage title={t("User details")}>
        <ResultsStatus query={detailQuery} empty={false} />
      </OperatorPage>
    );
  }
  const user = detailQuery.data;

  return (
    <OperatorPage title={t("User details")}>
      {feedback ? <Alert role="status">{feedback}</Alert> : null}
      <SectionCard title={user.display_name ?? user.email}>
        <FieldList>
          <Field label={t("Email")}>{user.email}</Field>
          <Field label={t("Status")}>{tStatus(user.status)}</Field>
          <Field label={t("Member since")}>{new Date(user.created_at).toLocaleString()}</Field>
          {user.banned_reason ? (
            <Field label={t("Reason (required)")}>{user.banned_reason}</Field>
          ) : null}
        </FieldList>
      </SectionCard>
      <UserActionsSection
        banned={user.status === "banned"}
        onDone={invalidateUser}
        userId={userId}
      />
      <UserWorkspacesSection user={user} />
      <OperatorAuditSection userId={userId} />
    </OperatorPage>
  );
}
