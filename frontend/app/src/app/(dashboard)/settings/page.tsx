import { errorMessage, isWorkspaceRole } from "@medias/domain";
import { useCallback, useMemo, useRef, useState } from "react";
import { Navigate } from "@tanstack/react-router";
import { Crown, MoreHorizontal, UserPlus, UserMinus } from "lucide-react";

import { IslandConfirm } from "@/components/layout/island-confirm";
import { useWorkspace } from "@/context/workspace.context";
import { useSessionScope } from "@/hooks/use-session-scope";
import { workspaceRoleLabel } from "@/lib/format";
import { PasswordField } from "@/components/auth/password-field";
import { useI18n } from "@/lib/i18n";
import {
  clearWorkspaceNameDraft,
  readWorkspaceNameDraft,
  saveWorkspaceNameDraft,
  settingsDraftKey,
} from "@/lib/settings-drafts";
import {
  useCreateWorkspaceInvitation,
  useDeleteInstallationMember,
  useInstallation,
  useReactivateInstallationMember,
  useRemoveWorkspaceMember,
  useRenameWorkspace,
  useResendWorkspaceInvitation,
  useRevokeWorkspaceInvitation,
  useSuspendInstallationMember,
  useTransferInstallationOwnership,
  useUpdateWorkspaceMember,
  useWorkspaceAudit,
  useWorkspaceInvitations,
  useWorkspaceMembers,
} from "@/lib/queries";
import { toast } from "@medias/ui/toast";
import { AvatarGenerated } from "@medias/ui/avatar";
import { Alert } from "@medias/ui/alert";
import { Button } from "@medias/ui/button";
import {
  CenterDialog,
  CenterDialogBody,
  CenterDialogContent,
  CenterDialogDescription,
  CenterDialogFooter,
  CenterDialogHeader,
  CenterDialogTitle,
} from "@medias/ui/center-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@medias/ui/dropdown-menu";
import { Input } from "@medias/ui/input";
import { Field, FieldList, SectionCard } from "@medias/ui/section-card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@medias/ui/select";
import { MeasuredSkeleton } from "@medias/ui/measured-skeleton";
import { MorphingText } from "@medias/ui/morphing-text";
import { StatusPill } from "@medias/ui/status-pill";
import { Switch } from "@medias/ui/switch";
import { TableHead, TableRow } from "@medias/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@medias/ui/tabs";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@medias/ui/tooltip";
import {
  CodepointCount,
  InputError,
  singleLineInputError,
} from "@/components/workspace/codepoint-input";
import {
  AUDIT_PAGE_SIZE,
  AuditLogTable,
  type AuditFilters,
} from "@/components/settings/audit-log-table";
import { RuntimeSettings } from "@/components/settings/runtime-settings";
import {
  StackedBody,
  StackedCell,
  StackedColumns,
  StackedHeader,
  StackedLabel,
  StackedRow,
  StackedTable,
} from "@/components/settings/stacked-table";
import type { WorkspaceMember, WorkspaceRole } from "@/types";

const ROLE_ORDER: readonly WorkspaceRole[] = ["admin", "editor", "viewer"];
const inviteEmailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function assignableRoles(installationOwner: boolean): readonly WorkspaceRole[] {
  return installationOwner ? ROLE_ORDER : (["editor", "viewer"] as const);
}

function memberLabel(member: WorkspaceMember): string {
  return member.display_name?.trim() || member.email;
}

export default function SettingsPage(): React.ReactElement {
  const { t, language } = useI18n();
  const { canManageSettings, isInstallationOwner, isLoading, user } = useWorkspace();
  const scope = useSessionScope();
  const workspaceId = user?.orgId ?? "";
  const workspaceNameDraftKey = settingsDraftKey({
    principalId: user?.id ?? null,
    workspaceId: workspaceId || null,
  });

  const installation = useInstallation(scope, workspaceId, canManageSettings && !!workspaceId);
  const membersQuery = useWorkspaceMembers(scope, workspaceId, canManageSettings && !!workspaceId);
  const invitationsQuery = useWorkspaceInvitations(
    scope,
    workspaceId,
    canManageSettings && !!workspaceId,
  );
  const [auditFilters, setAuditFilters] = useState<AuditFilters>({
    action: "",
    q: "",
    targetType: "",
  });
  const [auditOffset, setAuditOffset] = useState(0);
  const auditQuery = useWorkspaceAudit(
    scope,
    workspaceId,
    {
      action: auditFilters.action || undefined,
      limit: AUDIT_PAGE_SIZE,
      offset: auditOffset,
      q: auditFilters.q || undefined,
      target_type: auditFilters.targetType || undefined,
    },
    canManageSettings && !!workspaceId,
  );

  const invite = useCreateWorkspaceInvitation(scope);
  const resend = useResendWorkspaceInvitation(scope);
  const revoke = useRevokeWorkspaceInvitation(scope);
  const updateRole = useUpdateWorkspaceMember(scope);
  const removeMember = useRemoveWorkspaceMember(scope);
  const suspendMember = useSuspendInstallationMember(scope);
  const reactivateMember = useReactivateInstallationMember(scope);
  const deleteMember = useDeleteInstallationMember(scope);
  const transferOwner = useTransferInstallationOwnership(scope);
  const renameWorkspace = useRenameWorkspace(scope);
  const serverWorkspaceName = installation.data?.workspace.name ?? "";

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteRole, setInviteRole] = useState<WorkspaceRole>("editor");
  const inviteEmailRef = useRef<HTMLInputElement | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<WorkspaceMember | null>(null);
  const [removeTarget, setRemoveTarget] = useState<WorkspaceMember | null>(null);
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferTarget, setTransferTarget] = useState("");
  const [transferPassword, setTransferPassword] = useState("");
  const [workspaceNameDraftState, setWorkspaceNameDraftState] = useState<{
    key: string | null;
    value: string | null;
  }>(() => ({ key: workspaceNameDraftKey, value: readWorkspaceNameDraft(workspaceNameDraftKey) }));
  const workspaceNameDraft =
    workspaceNameDraftState.key === workspaceNameDraftKey
      ? workspaceNameDraftState.value
      : readWorkspaceNameDraft(workspaceNameDraftKey);
  const setWorkspaceNameDraft = useCallback(
    (value: string | null) => {
      if (value === null || value === serverWorkspaceName) {
        clearWorkspaceNameDraft(workspaceNameDraftKey);
        setWorkspaceNameDraftState({ key: workspaceNameDraftKey, value: null });
        return;
      }
      saveWorkspaceNameDraft(workspaceNameDraftKey, value);
      setWorkspaceNameDraftState({ key: workspaceNameDraftKey, value });
    },
    [serverWorkspaceName, workspaceNameDraftKey],
  );

  const applyAuditFilters = useCallback((patch: Partial<AuditFilters>) => {
    setAuditFilters((previous) => ({ ...previous, ...patch }));
    setAuditOffset(0);
  }, []);
  const handleAuditSearch = useCallback(
    (q: string) => applyAuditFilters({ q }),
    [applyAuditFilters],
  );
  const resetAuditFilters = useCallback(() => {
    setAuditFilters({ action: "", q: "", targetType: "" });
    setAuditOffset(0);
  }, []);

  const members = useMemo(() => membersQuery.data?.members ?? [], [membersQuery.data]);
  const workspaceNameValue = workspaceNameDraft ?? serverWorkspaceName;
  const workspaceNameError = singleLineInputError(workspaceNameValue, 200, t);
  const invitations = invitationsQuery.data?.invitations ?? [];
  const roles = assignableRoles(isInstallationOwner);
  const transferCandidates = useMemo(
    () =>
      members.filter(
        (member) =>
          member.role === "admin" && member.status === "active" && !member.is_installation_owner,
      ),
    [members],
  );

  if (isLoading) {
    return (
      <MeasuredSkeleton
        label={t("Loading settings…")}
        sample={
          <div className="space-y-4">
            <div className="h-8 w-48 rounded-chip bg-muted" />
            <div className="h-32 rounded-card border border-line bg-surface p-4">
              <span className="block h-4 w-40 rounded-chip bg-muted" />
              <span className="mt-3 block h-3 w-64 max-w-full rounded-chip bg-muted" />
            </div>
            <div className="h-48 rounded-card border border-line bg-surface p-4">
              <span className="block h-4 w-52 rounded-chip bg-muted" />
              <span className="mt-4 block h-24 rounded-control bg-muted" />
            </div>
          </div>
        }
      />
    );
  }

  if (user && !canManageSettings) {
    return <Navigate to="/posts" replace />;
  }

  const loadFailed = Boolean(
    invitationsQuery.error ?? membersQuery.error ?? auditQuery.error ?? installation.error,
  );
  const failureToast = (title: string) => (cause: unknown) => {
    toast(title, {
      description: errorMessage(cause, t("Try again in a moment.")),
      variant: "error",
    });
  };

  const runInvite = async () => {
    const email = inviteEmail.trim().toLowerCase();
    if (!inviteEmailPattern.test(email)) {
      setInviteError(t("Enter a valid email address."));
      inviteEmailRef.current?.focus();
      return;
    }
    if (invitations.some((invitation) => invitation.email.toLowerCase() === email)) {
      setInviteError(t("A pending invitation already exists for this address."));
      inviteEmailRef.current?.focus();
      return;
    }
    try {
      await invite.mutateAsync({
        email,
        role: inviteRole,
        workspaceId,
      });
      setInviteEmail("");
      setInviteError(null);
      setInviteOpen(false);
      toast(t("Invitation sent"), {
        description: t("The invitation email carries a single-use acceptance link."),
        variant: "success",
      });
    } catch (cause) {
      const message = errorMessage(cause, t("Try again in a moment."));
      setInviteError(message);
      inviteEmailRef.current?.focus();
      failureToast(t("The invitation could not be sent"))(cause);
    }
  };

  const runWorkspaceRename = async () => {
    const name = workspaceNameValue.trim();
    if (!name || workspaceNameError) return;
    try {
      await renameWorkspace.mutateAsync({ name, workspaceId });
      setWorkspaceNameDraft(null);
      toast(t("Workspace renamed"), {
        description: t("The new name is visible to every member."),
        variant: "success",
      });
    } catch (cause) {
      failureToast(t("The workspace could not be renamed"))(cause);
    }
  };

  return (
    <section className="flex min-h-0 flex-1 flex-col gap-4">
      {loadFailed && (
        <Alert variant="destructive">
          {t("Some settings could not be loaded. Try again in a moment.")}
        </Alert>
      )}

      <Tabs defaultValue="members" className="flex min-h-0 flex-1 flex-col gap-4">
        <TabsList id="settings-tabs" className="w-full justify-start @md:w-auto @md:self-start">
          <TabsTrigger value="members" className="flex-auto px-1 @md:px-2.5">
            {t("Members")}
          </TabsTrigger>
          <TabsTrigger value="workspace" className="flex-auto px-1 @md:px-2.5">
            {t("Workspace")}
          </TabsTrigger>
          <TabsTrigger value="audit" className="flex-auto px-1 @md:px-2.5">
            {t("Audit")}
          </TabsTrigger>
          {isInstallationOwner && (
            <TabsTrigger value="runtime" className="flex-auto px-1 @md:px-2.5">
              {t("Runtime")}
            </TabsTrigger>
          )}
        </TabsList>

        <TabsContent
          value="members"
          className="mt-0 min-h-0 flex-1 overflow-y-auto pb-island @2xl:pr-1"
        >
          <div className="max-w-2xl space-y-4">
            <SectionCard
              title={t("Members")}
              description={t(
                "Roles decide who can publish, configure channels, and administer access.",
              )}
              actions={
                <Button
                  type="button"
                  size="sm"
                  disabled={
                    !canManageSettings ||
                    (installation.data?.seats_used ?? 0) >= (installation.data?.seat_limit ?? 10)
                  }
                  onClick={() => {
                    setInviteRole(roles[0] ?? "editor");
                    setInviteOpen(true);
                  }}
                >
                  <UserPlus className="size-4" aria-hidden="true" />
                  {t("Invite")}
                </Button>
              }
            >
              <div className="@container -mx-5 -mb-4 overflow-x-auto rounded-b-card border-t border-line-soft">
                <TooltipProvider>
                  <StackedTable
                    variant="spreadsheet"

                    aria-label={t("Workspace members")}
                  >
                    <StackedColumns>
                      <col />
                      <col className="w-33" />
                      <col className="w-40" />
                      <col className="w-12" />
                    </StackedColumns>
                    <StackedHeader>
                      <TableRow>
                        <TableHead>{t("Member")}</TableHead>
                        <TableHead>{t("Role")}</TableHead>
                        <TableHead>{t("Status")}</TableHead>
                        <TableHead>
                          <span className="sr-only">{t("Actions")}</span>
                        </TableHead>
                      </TableRow>
                    </StackedHeader>
                    <StackedBody>
                      {membersQuery.isPending ? (
                        <></>
                      ) : members.length === 0 ? (
                        <StackedRow>
                          <StackedCell colSpan={4} className="h-10 text-sm text-ink-2">
                            {t("No members yet.")}
                          </StackedCell>
                        </StackedRow>
                      ) : (
                        members.map((member) => (
                          <MemberRow
                            key={member.user_id}
                            actorUserId={user?.id ?? ""}
                            assignableRoles={roles}
                            canSuspend={isInstallationOwner}
                            isInstallationOwner={isInstallationOwner}
                            member={member}
                            onDelete={() => {
                              setDeleteConfirmation("");
                              setDeleteTarget(member);
                            }}
                            onReactivate={() =>
                              reactivateMember.mutate(
                                { memberId: member.user_id, workspaceId },
                                {
                                  onError: failureToast(t("The member could not be reactivated")),
                                  onSuccess: () =>
                                    toast(t("Member reactivated"), {
                                      description: t("The member can sign in again."),
                                      variant: "success",
                                    }),
                                },
                              )
                            }
                            onRemove={() => setRemoveTarget(member)}
                            onRoleChange={(role) =>
                              updateRole.mutate(
                                { memberId: member.user_id, role, workspaceId },
                                {
                                  onError: failureToast(t("The role could not be changed")),
                                  onSuccess: () =>
                                    toast(t("Role updated"), {
                                      description: t(
                                        "The change applies on the member’s next request.",
                                      ),
                                      variant: "success",
                                    }),
                                },
                              )
                            }
                            onSuspend={() =>
                              suspendMember.mutate(
                                { memberId: member.user_id, reason: undefined, workspaceId },
                                {
                                  onError: failureToast(t("The member could not be suspended")),
                                  onSuccess: () =>
                                    toast(t("Member suspended"), {
                                      description: t(
                                        "Their sessions were revoked and the Seat was freed.",
                                      ),
                                      variant: "success",
                                    }),
                                },
                              )
                            }
                          />
                        ))
                      )}
                    </StackedBody>
                  </StackedTable>
                  {membersQuery.isPending && (
                    <MeasuredSkeleton
                      label={t("Loading members…")}
                      sample={
                        <StackedTable variant="spreadsheet" aria-hidden="true">
                          <StackedColumns>
                            <col />
                            <col className="w-33" />
                            <col className="w-40" />
                            <col className="w-12" />
                          </StackedColumns>
                          <StackedBody>
                            {[0, 1, 2].map((key) => (
                              <StackedRow key={key}>
                                <StackedCell className="@max-xl:w-full">
                                  <div className="flex items-center gap-3">
                                    <span className="size-8 rounded-full bg-muted" />
                                    <div className="space-y-1.5">
                                      <span className="block h-3.5 w-32 rounded-chip bg-muted" />
                                      <span className="block h-3 w-44 rounded-chip bg-muted" />
                                    </div>
                                  </div>
                                </StackedCell>
                                <StackedCell>
                                  <span className="block h-7 w-24 rounded-chip bg-muted" />
                                </StackedCell>
                                <StackedCell>
                                  <span className="block h-5 w-16 rounded-chip bg-muted" />
                                </StackedCell>
                                <StackedCell className="@max-xl:ml-auto">
                                  <span className="ml-auto block size-7 rounded-control bg-muted" />
                                </StackedCell>
                              </StackedRow>
                            ))}
                          </StackedBody>
                        </StackedTable>
                      }
                    />
                  )}
                </TooltipProvider>
              </div>
            </SectionCard>

            <SectionCard
              title={t("Pending invitations")}
              description={t(
                "Pending invitations reserve a Seat until they are accepted or revoked.",
              )}
            >
              <div className="@container -mx-5 -mb-4 overflow-x-auto rounded-b-card border-t border-line-soft">
                <StackedTable
                  variant="spreadsheet"

                  aria-label={t("Pending invitations")}
                >
                  <StackedColumns>
                    <col />
                    <col className="w-33" />
                    <col className="w-32" />
                    <col className="w-48" />
                  </StackedColumns>
                  <StackedHeader>
                    <TableRow>
                      <TableHead>{t("Email")}</TableHead>
                      <TableHead>{t("Role")}</TableHead>
                      <TableHead>{t("Expires")}</TableHead>
                      <TableHead>{t("Actions")}</TableHead>
                    </TableRow>
                  </StackedHeader>
                  <StackedBody>
                    {invitations.length === 0 ? (
                      <StackedRow>
                        <StackedCell colSpan={4} className="h-10 text-sm text-ink-2">
                          {t("No pending invitations.")}
                        </StackedCell>
                      </StackedRow>
                    ) : (
                      invitations.map((invitation) => (
                        <StackedRow key={invitation.id}>
                          <StackedCell className="@max-xl:w-full">
                            <span
                              title={invitation.email}
                              className="block max-w-56 truncate text-sm font-medium text-ink @max-xl:max-w-none"
                            >
                              {invitation.email}
                            </span>
                          </StackedCell>
                          <StackedCell>
                            <StatusPill tone="neutral">
                              {workspaceRoleLabel(t, invitation.role)}
                            </StatusPill>
                          </StackedCell>
                          <StackedCell>
                            <StackedLabel>{t("Expires")}</StackedLabel>
                            <time
                              dateTime={invitation.expires_at}
                              className="whitespace-nowrap text-xs text-ink-3"
                            >
                              {new Date(invitation.expires_at).toLocaleDateString(language)}
                            </time>
                          </StackedCell>
                          <StackedCell className="@max-xl:w-full">
                            <div className="flex flex-wrap items-center gap-2 @max-xl:justify-end">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={resend.isPending}
                                onClick={() =>
                                  resend.mutate(
                                    { invitationId: invitation.id, workspaceId },
                                    {
                                      onError: failureToast(
                                        t("The invitation could not be resent"),
                                      ),
                                      onSuccess: () =>
                                        toast(t("Invitation resent"), {
                                          description: t("The previous link no longer works."),
                                          variant: "success",
                                        }),
                                    },
                                  )
                                }
                              >
                                {t("Resend")}
                              </Button>
                              <Button
                                type="button"
                                variant="danger"
                                size="sm"
                                disabled={revoke.isPending}
                                onClick={() =>
                                  revoke.mutate(
                                    { invitationId: invitation.id, workspaceId },
                                    {
                                      onError: failureToast(
                                        t("The invitation could not be revoked"),
                                      ),
                                      onSuccess: () =>
                                        toast(t("Invitation revoked"), {
                                          description: t("The reserved Seat is free again."),
                                          variant: "success",
                                        }),
                                    },
                                  )
                                }
                              >
                                {t("Revoke")}
                              </Button>
                            </div>
                          </StackedCell>
                        </StackedRow>
                      ))
                    )}
                  </StackedBody>
                </StackedTable>
              </div>
            </SectionCard>
          </div>
        </TabsContent>

        <TabsContent
          value="workspace"
          className="mt-0 min-h-0 flex-1 overflow-y-auto pb-island @2xl:pr-1"
        >
          <div className="max-w-2xl space-y-4">
            <SectionCard
              title={t("General")}
              actions={
                <CodepointCount id="workspace-name-count" value={workspaceNameValue} limit={200} />
              }
              description={t("Every member shares this workspace. There is no personal workspace.")}
              footer={
                <>
                  {workspaceNameDraft !== null && (
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={renameWorkspace.isPending}
                      onClick={() => setWorkspaceNameDraft(null)}
                    >
                      {t("Cancel")}
                    </Button>
                  )}
                  <Button
                    type="button"
                    disabled={
                      renameWorkspace.isPending ||
                      !workspaceNameValue.trim() ||
                      workspaceNameError !== null ||
                      workspaceNameValue.trim() === installation.data?.workspace.name
                    }
                    onClick={() => void runWorkspaceRename()}
                  >
                    <MorphingText
                      value={renameWorkspace.isPending ? t("Saving…") : t("Save name")}
                      locale={language}
                      morphDigits={false}
                    />
                  </Button>
                </>
              }
            >
              <div className="flex flex-col gap-1.5">
                <Input
                  id="workspace-name"
                  aria-label={t("Workspace name")}
                  value={workspaceNameValue}
                  onChange={(event) =>
                    setWorkspaceNameDraft(
                      event.target.value === serverWorkspaceName ? null : event.target.value,
                    )
                  }
                  aria-describedby="workspace-name-count workspace-name-error"
                  aria-invalid={workspaceNameError !== null}
                />
                <InputError id="workspace-name-error" message={workspaceNameError} />
              </div>
            </SectionCard>
            <SectionCard title={t("Seat usage")}>
              <FieldList>
                <Field label={t("Seats used")}>
                  <span className="tabular-nums">
                    {installation.data?.seats_used ?? 0} / {installation.data?.seat_limit ?? 10}
                  </span>
                </Field>
                <Field label={t("Active members")}>
                  <span className="tabular-nums">{installation.data?.members_active ?? 0}</span>
                </Field>
                <Field label={t("Pending invitations")}>
                  <span className="tabular-nums">
                    {installation.data?.invitations_pending ?? 0}
                  </span>
                </Field>
              </FieldList>
            </SectionCard>
            {isInstallationOwner && (
              <SectionCard
                title={t("Installation ownership")}
                actions={
                  <Button
                    type="button"
                    variant="outline"
                    disabled={transferCandidates.length === 0}
                    onClick={() => {
                      setTransferTarget(transferCandidates[0]?.user_id ?? "");
                      setTransferOpen(true);
                    }}
                  >
                    {t("Transfer ownership")}
                  </Button>
                }
              />
            )}
          </div>
        </TabsContent>

        <TabsContent
          value="runtime"
          className="mt-0 min-h-0 flex-1 overflow-y-auto pb-island @2xl:pr-1"
        >
          <RuntimeSettings enabled={isInstallationOwner} />
        </TabsContent>

        <TabsContent value="audit" className="mt-0 flex min-h-0 flex-1 flex-col gap-3 pb-island">
          <AuditLogTable
            entries={auditQuery.data?.entries ?? []}
            filters={auditFilters}
            hasMore={auditQuery.data?.has_more ?? false}
            isPending={auditQuery.isPending}
            isRefreshing={auditQuery.isFetching}
            offset={auditOffset}
            onActionChange={(action) => applyAuditFilters({ action })}
            onOffsetChange={setAuditOffset}
            onRefresh={() => void auditQuery.refetch()}
            onReset={resetAuditFilters}
            onSearchChange={handleAuditSearch}
            onTargetTypeChange={(targetType) => applyAuditFilters({ targetType })}
          />
        </TabsContent>
      </Tabs>

      <CenterDialog
        open={inviteOpen}
        onOpenChange={(open) => {
          setInviteOpen(open);
          if (!open) setInviteError(null);
        }}
      >
        <CenterDialogContent closeLabel={t("Close")} aria-describedby={undefined}>
          <CenterDialogHeader>
            <CenterDialogTitle>{t("Invite a member")}</CenterDialogTitle>
            <CenterDialogDescription>
              {t("The invitation is bound to this email and expires in seven days.")}
            </CenterDialogDescription>
          </CenterDialogHeader>
          <CenterDialogBody>
            <div className="space-y-2">
              <label htmlFor="invite-email" className="text-sm font-medium text-ink">
                {t("Email address")}
              </label>
              <Input
                id="invite-email"
                ref={inviteEmailRef}
                type="email"
                autoComplete="off"
                value={inviteEmail}
                aria-invalid={inviteError ? true : undefined}
                aria-describedby={inviteError ? "invite-email-error" : undefined}
                onChange={(event) => {
                  setInviteEmail(event.target.value);
                  setInviteError(null);
                }}
              />
              {inviteError && (
                <p id="invite-email-error" role="alert" className="text-xs text-red">
                  {inviteError}
                </p>
              )}
            </div>
            <div className="space-y-2">
              <label htmlFor="invite-role" className="text-sm font-medium text-ink">
                {t("Role")}
              </label>
              <Select
                value={inviteRole}
                onValueChange={(value) => {
                  if (isWorkspaceRole(value)) setInviteRole(value);
                }}
              >
                <SelectTrigger id="invite-role">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {roles.map((role) => (
                    <SelectItem key={role} value={role}>
                      {workspaceRoleLabel(t, role)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </CenterDialogBody>
          <CenterDialogFooter>
            <Button type="button" variant="ghost" onClick={() => setInviteOpen(false)}>
              {t("Cancel")}
            </Button>
            <Button
              type="button"
              disabled={invite.isPending || !inviteEmail.trim()}
              onClick={() => void runInvite()}
            >
              {invite.isPending ? t("Sending…") : t("Send invitation")}
            </Button>
          </CenterDialogFooter>
        </CenterDialogContent>
      </CenterDialog>

      <IslandConfirm
        open={removeTarget !== null}
        icon={UserMinus}
        title={t("Remove this member?")}
        description={t(
          "Their Workspace membership is removed and the Seat is freed. The account and its content attribution remain.",
        )}
        cancelLabel={t("Cancel")}
        confirmLabel={removeMember.isPending ? t("Removing…") : t("Remove member")}
        busy={removeMember.isPending}
        onCancel={() => setRemoveTarget(null)}
        onConfirm={() => {
          if (!removeTarget) return;
          removeMember.mutate(
            { memberId: removeTarget.user_id, workspaceId },
            {
              onError: failureToast(t("The member could not be removed")),
              onSuccess: () => {
                setRemoveTarget(null);
                toast(t("Member removed"), {
                  variant: "success",
                });
              },
            },
          );
        }}
      />

      <IslandConfirm
        open={deleteTarget !== null}
        title={t("Delete this account?")}
        description={t(
          "This permanently removes the account and its sessions. Workspace content stays intact.",
        )}
        cancelLabel={t("Cancel")}
        confirmLabel={deleteMember.isPending ? t("Deleting…") : t("Delete account")}
        busy={deleteMember.isPending}
        confirmDisabled={
          !deleteTarget ||
          deleteConfirmation.trim().toLowerCase() !== deleteTarget.email.toLowerCase()
        }
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (!deleteTarget) return;
          deleteMember.mutate(
            {
              confirmEmail: deleteTarget.email,
              memberId: deleteTarget.user_id,
              workspaceId,
            },
            {
              onError: failureToast(t("The account could not be deleted")),
              onSuccess: () => {
                setDeleteTarget(null);
                toast(t("Account deleted"), {
                  variant: "success",
                });
              },
            },
          );
        }}
      >
        {deleteTarget && (
          <div className="space-y-2 text-center">
            <label htmlFor="delete-confirm" className="text-sm font-medium">
              {t("Type {email} to confirm", { email: deleteTarget.email })}
            </label>
            <Input
              id="delete-confirm"
              value={deleteConfirmation}
              onChange={(event) => setDeleteConfirmation(event.target.value)}
            />
          </div>
        )}
      </IslandConfirm>

      <CenterDialog open={transferOpen} onOpenChange={setTransferOpen}>
        <CenterDialogContent closeLabel={t("Close")} aria-describedby={undefined}>
          <CenterDialogHeader>
            <CenterDialogTitle>{t("Transfer installation ownership")}</CenterDialogTitle>
            <CenterDialogDescription>
              {t("You remain a Workspace Admin after the transfer.")}
            </CenterDialogDescription>
          </CenterDialogHeader>
          <CenterDialogBody>
            <div className="space-y-2">
              <label htmlFor="transfer-target" className="text-sm font-medium text-ink">
                {t("New Installation Owner")}
              </label>
              <Select value={transferTarget} onValueChange={setTransferTarget}>
                <SelectTrigger id="transfer-target">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {transferCandidates.map((member) => (
                    <SelectItem key={member.user_id} value={member.user_id}>
                      {memberLabel(member)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <PasswordField
              id="transfer-password"
              label={t("Your password")}
              autoComplete="current-password"
              disabled={transferOwner.isPending}
              value={transferPassword}
              onChange={setTransferPassword}
            />
          </CenterDialogBody>
          <CenterDialogFooter>
            <Button type="button" variant="ghost" onClick={() => setTransferOpen(false)}>
              {t("Cancel")}
            </Button>
            <Button
              type="button"
              disabled={transferOwner.isPending || !transferTarget || !transferPassword}
              onClick={() => {
                transferOwner.mutate(
                  { password: transferPassword, targetUserId: transferTarget, workspaceId },
                  {
                    onError: failureToast(t("Ownership could not be transferred")),
                    onSuccess: () => {
                      setTransferOpen(false);
                      setTransferPassword("");
                      toast(t("Ownership transferred"), {
                        description: t("You remain a Workspace Admin."),
                        variant: "success",
                      });
                    },
                  },
                );
              }}
            >
              {transferOwner.isPending ? t("Transferring…") : t("Transfer ownership")}
            </Button>
          </CenterDialogFooter>
        </CenterDialogContent>
      </CenterDialog>
    </section>
  );
}

function MemberRow({
  actorUserId,
  assignableRoles: roles,
  canSuspend,
  isInstallationOwner,
  member,
  onDelete,
  onReactivate,
  onRemove,
  onRoleChange,
  onSuspend,
}: {
  actorUserId: string;
  assignableRoles: readonly WorkspaceRole[];
  canSuspend: boolean;
  isInstallationOwner: boolean;
  member: WorkspaceMember;
  onDelete: () => void;
  onReactivate: () => void;
  onRemove: () => void;
  onRoleChange: (role: WorkspaceRole) => void;
  onSuspend: () => void;
}): React.ReactElement {
  const { t } = useI18n();
  const isSelf = member.user_id === actorUserId;
  const isOwnerRow = member.is_installation_owner;
  const roleLocked = isOwnerRow || (member.role === "admin" && !isInstallationOwner) || isSelf;
  const canLifecycle = canSuspend && !isSelf && !isOwnerRow;
  const canRemove = !isSelf && !isOwnerRow && (isInstallationOwner || member.role !== "admin");
  const canDelete = canLifecycle;
  const active = member.status === "active";
  return (
    <StackedRow data-testid={`member-row-${member.user_id}`}>
      <StackedCell className="@max-xl:w-full @max-xl:pr-12">
        <div className="flex min-w-0 items-center gap-2">
          <AvatarGenerated
            seed={member.user_id}
            imageSrc={member.avatar_url}
            label={memberLabel(member)}
            className="size-6"
          />
          <div className="flex min-w-0 flex-col @xl:flex-row @xl:items-center @xl:gap-2">
            <span className="flex min-w-0 items-center gap-2">
              <span className="truncate text-(length:--font-size-ui) font-medium text-ink">
                {memberLabel(member)}
                {isSelf ? ` · ${t("You")}` : ""}
              </span>
              {isOwnerRow && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span
                      tabIndex={0}
                      role="img"
                      aria-label={t("Installation Owner")}
                      className="inline-flex shrink-0 items-center rounded-chip outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Crown className="size-3.5 text-ink-3" aria-hidden="true" />
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>{t("Installation Owner")}</TooltipContent>
                </Tooltip>
              )}
            </span>
            <span className="truncate text-xs text-ink-3">{member.email}</span>
          </div>
        </div>
      </StackedCell>
      <StackedCell>
        <Select
          value={member.role}
          onValueChange={(value) => {
            if (isWorkspaceRole(value)) onRoleChange(value);
          }}
          disabled={roleLocked}
        >
          <SelectTrigger
            className="w-28"
            aria-label={t("Role for {name}", { name: memberLabel(member) })}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ROLE_ORDER.flatMap((role) =>
              roles.includes(role) || role === member.role
                ? [
                    <SelectItem key={role} value={role}>
                      {workspaceRoleLabel(t, role)}
                    </SelectItem>,
                  ]
                : [],
            )}
          </SelectContent>
        </Select>
      </StackedCell>
      <StackedCell className="@max-xl:ml-auto">
        <span className="flex items-center gap-2">
          <Switch
            checked={active}
            disabled={!canLifecycle}
            aria-label={t("Toggle active state for {name}", { name: memberLabel(member) })}
            onCheckedChange={(checked) => {
              if (checked) onReactivate();
              else onSuspend();
            }}
          />
          <span className="text-xs text-ink-2">{active ? t("Active") : t("Suspended")}</span>
        </span>
      </StackedCell>
      <StackedCell className="text-right @max-xl:absolute @max-xl:top-2 @max-xl:right-2">
        {(canRemove || canDelete) && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                aria-label={t("Actions for {name}", { name: memberLabel(member) })}
              >
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {canRemove && (
                <DropdownMenuItem tone="danger" onSelect={onRemove}>
                  {t("Remove")}
                </DropdownMenuItem>
              )}
              {canRemove && canDelete && <DropdownMenuSeparator />}
              {canDelete && (
                <DropdownMenuItem tone="danger" onSelect={onDelete}>
                  {t("Delete account")}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </StackedCell>
    </StackedRow>
  );
}
