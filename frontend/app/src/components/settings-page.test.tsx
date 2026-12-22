// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderTestRoutes, TestMemoryRouter } from "@/test/router";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import {
  clearSettingsDrafts,
  readWorkspaceNameDraft,
  settingsDraftKey,
} from "@/lib/settings-drafts";

const { deleteMutation, inviteMutation, mutation, removeMutation, workspace } = vi.hoisted(() => {
  const workspace = {
    canManageSettings: true,
    canManageConfiguration: true,
    canWriteContent: true,
    isAdmin: true,
    isInstallationOwner: true,
    user: {
      email: "alpha@medias.local",
      id: "10000000-0000-4000-8000-000000000001",
      name: "Alpha Creator",
      orgId: "20000000-0000-4000-8000-000000000005",
      role: "admin",
      isInstallationOwner: true,
    },
  };
  const mutation = () => ({ isPending: false, mutate: vi.fn(), mutateAsync: vi.fn() });
  const inviteMutation = { isPending: false, mutate: vi.fn(), mutateAsync: vi.fn() };
  const removeMutation = mutation();
  const deleteMutation = mutation();
  return { deleteMutation, inviteMutation, mutation, removeMutation, workspace };
});

vi.mock("@/context/workspace.context", () => ({
  useWorkspace: () => workspace,
}));
vi.mock("@/hooks/use-session-scope", () => ({
  useSessionScope: () => ({
    brandProfileId: null,
    isSignedIn: true,
    workspaceId: workspace.user.orgId,
  }),
}));

vi.mock("@/lib/queries", () => ({
  useInstallation: () => ({
    data: {
      installation_owner_user_id: workspace.user.id,
      invitations_pending: 1,
      members_active: 4,
      seat_limit: 10,
      seats_used: 5,
      workspace: {
        created_at: "2026-01-01T00:00:00.000Z",
        id: workspace.user.orgId,
        name: "Shared Studio",
        role: "admin",
        slug: "shared-studio",
        updated_at: "2026-01-01T00:00:00.000Z",
      },
    },
    error: null,
    isPending: false,
  }),
  useWorkspaceMembers: () => ({
    data: {
      members: [
        {
          avatar_url: null,
          created_at: "2026-01-01T00:00:00.000Z",
          display_name: "Alpha Creator",
          email: "alpha@medias.local",
          is_installation_owner: true,
          role: "admin",
          status: "active",
          suspended_at: null,
          updated_at: "2026-01-01T00:00:00.000Z",
          user_id: workspace.user.id,
        },
        {
          avatar_url: null,
          created_at: "2026-01-02T00:00:00.000Z",
          display_name: "Gamma Editor",
          email: "gamma@medias.local",
          is_installation_owner: false,
          role: "editor",
          status: "active",
          suspended_at: null,
          updated_at: "2026-01-02T00:00:00.000Z",
          user_id: "10000000-0000-4000-8000-000000000003",
        },
        {
          avatar_url: null,
          created_at: "2026-01-03T00:00:00.000Z",
          display_name: "Epsilon Suspended",
          email: "epsilon@medias.local",
          is_installation_owner: false,
          role: "viewer",
          status: "suspended",
          suspended_at: "2026-01-03T00:00:00.000Z",
          updated_at: "2026-01-03T00:00:00.000Z",
          user_id: "10000000-0000-4000-8000-000000000005",
        },
        {
          avatar_url: null,
          created_at: "2026-01-04T00:00:00.000Z",
          display_name: "Beta Admin",
          email: "beta@medias.local",
          is_installation_owner: false,
          role: "admin",
          status: "active",
          suspended_at: null,
          updated_at: "2026-01-04T00:00:00.000Z",
          user_id: "10000000-0000-4000-8000-000000000002",
        },
      ],
    },
    error: null,
    isPending: false,
  }),
  useWorkspaceInvitations: () => ({
    data: {
      invitations: [
        {
          created_at: "2026-01-01T00:00:00.000Z",
          email: "pending.invitee@medias.local",
          expires_at: "2026-01-08T00:00:00.000Z",
          id: "f0000000-0000-4000-8000-000000000001",
          org_id: workspace.user.orgId,
          role: "editor",
          status: "pending",
          updated_at: "2026-01-01T00:00:00.000Z",
        },
      ],
    },
    error: null,
    isPending: false,
  }),
  useWorkspaceAudit: () => ({
    data: {
      entries: [
        {
          action: "member.role_changed",
          actor: { display_name: "Alpha Creator", email: "alpha@medias.local" },
          after: { role: "editor" },
          before: { role: "viewer" },
          created_at: "2026-01-01T00:05:00.000Z",
          id: "f0000000-0000-4000-8000-000000000013",
          request_id: "seed-admin-demo-role",
          target_id: "10000000-0000-4000-8000-000000000003",
          target_type: "member",
        },
      ],
      has_more: false,
      limit: 100,
      offset: 0,
    },
    error: null,
    isPending: false,
  }),
  useCreateWorkspaceInvitation: () => inviteMutation,
  useResendWorkspaceInvitation: mutation,
  useRevokeWorkspaceInvitation: mutation,
  useUpdateWorkspaceMember: mutation,
  useRemoveWorkspaceMember: () => removeMutation,
  useSuspendInstallationMember: mutation,
  useReactivateInstallationMember: mutation,
  useDeleteInstallationMember: () => deleteMutation,
  useTransferInstallationOwnership: mutation,
  useRenameWorkspace: mutation,
}));

import SettingsPage from "@/app/(dashboard)/settings/page";
import { I18nProvider, useI18n } from "@/lib/i18n";

function LanguageProbe() {
  const { setLanguage } = useI18n();
  return <button onClick={() => setLanguage("es")}>Use Spanish</button>;
}

afterEach(() => {
  cleanup();
  clearSettingsDrafts();
});

async function renderSettings() {
  return renderTestRoutes(
    [
      { path: "/settings", component: SettingsPage },
      { path: "/posts", component: () => <p>Posts destination</p> },
    ],
    ["/settings"],
  );
}

describe("settings administration surface", () => {
  it("formats invitation expiry dates in the selected application language", async () => {
    const { container } = render(
      <I18nProvider>
        <LanguageProbe />
        <TestMemoryRouter>
          <SettingsPage />
        </TestMemoryRouter>
      </I18nProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Use Spanish" }));
    const expiry = container.querySelector('time[datetime="2026-01-08T00:00:00.000Z"]');
    await waitFor(() =>
      expect(expiry).toHaveTextContent(
        new Intl.DateTimeFormat("es").format(new Date("2026-01-08T00:00:00.000Z")),
      ),
    );
  });

  it("renders members, seats, and owner-only administration controls", async () => {
    await renderSettings();

    expect(screen.getByRole("table", { name: "Workspace members" })).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Pending invitations" })).toBeInTheDocument();
    expect(screen.getByText("gamma@medias.local")).toBeInTheDocument();
    expect(screen.getByText("epsilon@medias.local")).toBeInTheDocument();
    expect(screen.getByLabelText("Installation Owner")).toBeInTheDocument();
    expect(screen.getByText("Suspended")).toBeInTheDocument();
    expect(
      screen.getByRole("switch", { name: "Toggle active state for Epsilon Suspended" }),
    ).not.toBeChecked();
    expect(
      screen.getByRole("switch", { name: "Toggle active state for Gamma Editor" }),
    ).toBeChecked();
    expect(screen.getByRole("button", { name: "Actions for Gamma Editor" })).toBeInTheDocument();
    expect(screen.getByText("pending.invitee@medias.local")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Invite" }).length).toBeGreaterThan(0);

    const workspaceTab = screen.getByRole("tab", { name: "Workspace" });
    fireEvent.mouseDown(workspaceTab);
    fireEvent.click(workspaceTab);
    expect(screen.getByText("Seat usage")).toBeInTheDocument();
    expect(screen.getByText("5 / 10")).toBeInTheDocument();

    const auditTab = screen.getByRole("tab", { name: "Audit" });
    fireEvent.mouseDown(auditTab);
    fireEvent.click(auditTab);
    expect(screen.getByRole("table", { name: "Audit log" })).toBeInTheDocument();
    expect(screen.getByText("member.role_changed")).toBeInTheDocument();
    expect(screen.getByText(/alpha@medias.local/)).toBeInTheDocument();
  });

  it.each([
    ["not-an-address", "Enter a valid email address."],
    ["pending.invitee@medias.local", "A pending invitation already exists for this address."],
  ])("keeps invite error %s inside the dialog", async (email, message) => {
    inviteMutation.mutateAsync.mockReset();
    await renderSettings();

    fireEvent.click(screen.getAllByRole("button", { name: "Invite" })[0]);
    const input = screen.getByLabelText("Email address");
    fireEvent.change(input, { target: { value: email } });
    fireEvent.click(screen.getByRole("button", { name: "Send invitation" }));

    expect(screen.getByRole("alert")).toHaveTextContent(message);
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAttribute("aria-describedby", "invite-email-error");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(inviteMutation.mutateAsync).not.toHaveBeenCalled();
  });

  it("disables pristine workspace saves and preserves an unsaved rename across remounts", async () => {
    const first = await renderSettings();
    const openWorkspaceTab = () => {
      const tab = screen.getByRole("tab", { name: "Workspace" });
      fireEvent.mouseDown(tab);
      fireEvent.click(tab);
    };
    openWorkspaceTab();

    const input = screen.getByLabelText("Workspace name");
    expect(screen.getByRole("button", { name: "Save name" })).toBeDisabled();
    fireEvent.change(input, { target: { value: "Renamed Studio" } });
    expect(screen.getByRole("button", { name: "Save name" })).not.toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
    fireEvent.change(input, { target: { value: "Shared Studio" } });
    expect(
      readWorkspaceNameDraft(
        settingsDraftKey({ principalId: workspace.user.id, workspaceId: workspace.user.orgId }),
      ),
    ).toBeNull();
    fireEvent.change(input, { target: { value: "Renamed Studio" } });
    first.unmount();

    const second = await renderSettings();
    openWorkspaceTab();
    expect(screen.getByLabelText("Workspace name")).toHaveValue("Renamed Studio");

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByLabelText("Workspace name")).toHaveValue("Shared Studio");
    second.unmount();
  });

  it("keeps a trailing space after the current workspace name as a draft", async () => {
    await renderSettings();
    const tab = screen.getByRole("tab", { name: "Workspace" });
    fireEvent.mouseDown(tab);
    fireEvent.click(tab);

    const input = screen.getByLabelText("Workspace name");
    const draftKey = settingsDraftKey({
      principalId: workspace.user.id,
      workspaceId: workspace.user.orgId,
    });
    fireEvent.change(input, { target: { value: "Shared Studio " } });

    expect(input).toHaveValue("Shared Studio ");
    expect(readWorkspaceNameDraft(draftKey)).toBe("Shared Studio ");
    expect(screen.getByRole("button", { name: "Save name" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "Shared Studio Inc" } });
    expect(readWorkspaceNameDraft(draftKey)).toBe("Shared Studio Inc");
    expect(screen.getByRole("button", { name: "Save name" })).not.toBeDisabled();
  });

  it("opens the row menu for remove and owner-only delete", async () => {
    await renderSettings();

    fireEvent.pointerDown(screen.getByRole("button", { name: "Actions for Gamma Editor" }));
    expect(screen.getByRole("menuitem", { name: "Remove" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Delete account" })).toBeInTheDocument();
  });

  async function openMemberAction(action: string) {
    await renderSettings();
    fireEvent.pointerDown(screen.getByRole("button", { name: "Actions for Gamma Editor" }));
    fireEvent.click(screen.getByRole("menuitem", { name: action }));
    return screen.findByRole("alertdialog");
  }

  it("removes a member only after the confirmation", async () => {
    const confirmation = await openMemberAction("Remove");
    expect(confirmation).toHaveAccessibleName("Remove this member?");
    expect(removeMutation.mutate).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Remove member" }));
    expect(removeMutation.mutate).toHaveBeenCalledWith(
      {
        memberId: "10000000-0000-4000-8000-000000000003",
        workspaceId: workspace.user.orgId,
      },
      expect.anything(),
    );
  });

  it("deletes an account only after its email is typed", async () => {
    const confirmation = await openMemberAction("Delete account");
    expect(confirmation).toHaveAccessibleName("Delete this account?");
    const confirm = screen.getByRole("button", { name: "Delete account" });
    expect(confirm).toBeDisabled();

    fireEvent.change(screen.getByLabelText("Type gamma@medias.local to confirm"), {
      target: { value: "Gamma@medias.local " },
    });
    fireEvent.click(confirm);
    expect(deleteMutation.mutate).toHaveBeenCalledWith(
      {
        confirmEmail: "gamma@medias.local",
        memberId: "10000000-0000-4000-8000-000000000003",
        workspaceId: workspace.user.orgId,
      },
      expect.anything(),
    );
  });

  it("hides installation lifecycle actions from a non-owner admin", async () => {
    const original = { ...workspace, user: workspace.user };
    workspace.isInstallationOwner = false;
    workspace.user = { ...workspace.user, isInstallationOwner: false };
    try {
      await renderSettings();

      expect(screen.getByRole("button", { name: "Invite" })).toBeInTheDocument();
      expect(screen.getByRole("tab", { name: "Audit" })).toBeInTheDocument();
      expect(
        screen.getAllByRole("switch").every((control) => (control as HTMLButtonElement).disabled),
      ).toBe(true);
      expect(screen.getByRole("button", { name: "Actions for Gamma Editor" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Actions for Beta Admin" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Actions for Alpha Creator" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Transfer ownership" })).toBeNull();
    } finally {
      Object.assign(workspace, original);
    }
  });

  it("redirects a caller without administration capability to posts", async () => {
    const original = workspace.canManageSettings;
    workspace.canManageSettings = false;
    try {
      await renderSettings();
      await waitFor(() => expect(screen.getByText("Posts destination")).toBeInTheDocument());
    } finally {
      workspace.canManageSettings = original;
    }
  });
});
