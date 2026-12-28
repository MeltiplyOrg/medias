// @vitest-environment jsdom

import * as React from "react";
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Button } from "@medias/ui/button";
import {
  CenterDialog,
  CenterDialogContent,
  CenterDialogDescription,
  CenterDialogFooter,
  CenterDialogHeader,
  CenterDialogTitle,
  CenterDialogTrigger,
  NavigationDialogContent,
} from "@medias/ui/center-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@medias/ui/dropdown-menu";
import { DynamicIslandConfirm } from "@medias/ui/dynamic-island-confirm";
import { Popover, PopoverContent, PopoverTrigger } from "@medias/ui/popover";
import { SideDialog } from "@medias/ui/side-dialog";

afterEach(async () => {
  await act(async () => cleanup());
  vi.restoreAllMocks();
});

async function expectAxeClean(container: HTMLElement) {
  const result = await axe.run(container, {
    rules: { "color-contrast": { enabled: false } },
  });
  expect(result.violations).toEqual([]);
}

describe("dialog family on UI SDK behaviors", () => {
  it("exposes CenterDialog roles, names, states, focus containment, and axe-core compliance", async () => {
    const { container } = render(
      <>
        <button type="button">Outside control</button>
        <CenterDialog>
          <CenterDialogTrigger asChild>
            <Button type="button">Edit workspace</Button>
          </CenterDialogTrigger>
          <CenterDialogContent closeLabel="Dismiss editor">
            <CenterDialogHeader>
              <CenterDialogTitle>Workspace settings</CenterDialogTitle>
              <CenterDialogDescription>Rename the active workspace.</CenterDialogDescription>
            </CenterDialogHeader>
            <label>
              Workspace name
              <input defaultValue="Studio" />
            </label>
            <CenterDialogFooter>
              <Button type="button">Save changes</Button>
            </CenterDialogFooter>
          </CenterDialogContent>
        </CenterDialog>
      </>,
    );

    const trigger = screen.getByRole("button", { name: "Edit workspace" });
    const outside = screen.getByRole("button", { name: "Outside control" });
    const focusSpy = vi.spyOn(trigger, "focus");

    trigger.focus();
    fireEvent.click(trigger);

    const dialog = await screen.findByRole("dialog", { name: "Workspace settings" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAccessibleDescription("Rename the active workspace.");
    expect(dialog).toHaveAttribute("data-state", "open");
    expect(dialog).toHaveAttribute("data-open");

    const input = screen.getByRole("textbox", { name: "Workspace name" });
    const save = screen.getByRole("button", { name: "Save changes" });
    const close = screen.getByRole("button", { name: "Dismiss editor" });

    await waitFor(() => expect(input).toHaveFocus());

    close.focus();
    fireEvent.keyDown(close, { key: "Tab" });
    expect(input).toHaveFocus();

    fireEvent.keyDown(input, { key: "Tab", shiftKey: true });
    expect(close).toHaveFocus();
    expect(outside).not.toHaveFocus();

    save.focus();
    expect(save).toHaveFocus();

    await expectAxeClean(container);

    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
    expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true });
  });

  it("keeps SideDialog non-modal, closes it on an empty press, and restores opener focus", async () => {
    function SideDialogHarness() {
      const [open, setOpen] = React.useState(false);
      return (
        <>
          <button type="button">Background workspace control</button>
          <button type="button" onClick={() => setOpen(true)}>
            Open inspector
          </button>
          <p>Empty workspace space</p>
          <table>
            <tbody>
              <tr>
                <td>Another entry</td>
              </tr>
            </tbody>
          </table>
          <SideDialog
            open={open}
            onOpenChange={setOpen}
            title="Post inspector"
            description="Inspect post details alongside the workspace."
          >
            <button type="button">Inside inspector</button>
          </SideDialog>
        </>
      );
    }

    const { container } = render(<SideDialogHarness />);
    const background = screen.getByRole("button", { name: "Background workspace control" });
    const opener = screen.getByRole("button", { name: "Open inspector" });
    const focusSpy = vi.spyOn(opener, "focus");

    opener.focus();
    fireEvent.click(opener);

    const dialog = await screen.findByRole("dialog", { name: "Post inspector" });
    expect(dialog).not.toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAttribute("data-side-dialog");
    expect(dialog).toHaveAttribute("data-state", "open");
    await waitFor(() => expect(dialog).toHaveFocus());

    background.focus();
    expect(background).toHaveFocus();
    const press = (node: Element) => {
      fireEvent.pointerDown(node, { button: 0 });
      fireEvent.pointerUp(node, { button: 0 });
      fireEvent.click(node);
    };
    press(background);
    press(screen.getByText("Another entry"));
    expect(screen.getByRole("dialog", { name: "Post inspector" })).toBeInTheDocument();

    await expectAxeClean(container);

    press(screen.getByText("Empty workspace space"));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    opener.focus();
    fireEvent.click(opener);
    await screen.findByRole("dialog", { name: "Post inspector" });

    const inside = screen.getByRole("button", { name: "Inside inspector" });
    inside.focus();
    fireEvent.keyDown(inside, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(opener).toHaveFocus();
    expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true });

    // Reopen, move focus outside onto the background workspace control, and confirm
    // Escape still closes the non-modal side dialog and returns focus to the opener.
    fireEvent.click(opener);
    await screen.findByRole("dialog", { name: "Post inspector" });
    background.focus();
    expect(background).toHaveFocus();
    fireEvent.keyDown(background, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(opener).toHaveFocus();
  });

  it("returns focus into a centered dialog after its nested confirmation is cancelled", async () => {
    function NestedAlertHarness() {
      const [editorOpen, setEditorOpen] = React.useState(false);
      const [confirmOpen, setConfirmOpen] = React.useState(false);
      return (
        <>
          <Button type="button" onClick={() => setEditorOpen(true)}>
            Edit profile
          </Button>
          <CenterDialog open={editorOpen} onOpenChange={setEditorOpen}>
            <CenterDialogContent>
              <CenterDialogHeader>
                <CenterDialogTitle>Update Brand Profile</CenterDialogTitle>
                <CenterDialogDescription>Edit or remove this profile.</CenterDialogDescription>
              </CenterDialogHeader>
              <CenterDialogFooter>
                <Button type="button" onClick={() => setConfirmOpen(true)}>
                  Delete profile
                </Button>
              </CenterDialogFooter>
              <DynamicIslandConfirm
                open={confirmOpen}
                title="Delete Brand Profile"
                description="Permanent action."
                cancelLabel="Cancel"
                confirmLabel="Confirm"
                onCancel={() => setConfirmOpen(false)}
                onConfirm={() => setConfirmOpen(false)}
              />
            </CenterDialogContent>
          </CenterDialog>
        </>
      );
    }

    render(<NestedAlertHarness />);
    const editTrigger = screen.getByRole("button", { name: "Edit profile" });
    editTrigger.focus();
    fireEvent.click(editTrigger);

    const editor = await screen.findByRole("dialog", { name: "Update Brand Profile" });
    const deleteTrigger = screen.getByRole("button", { name: "Delete profile" });
    deleteTrigger.focus();
    fireEvent.click(deleteTrigger);

    const confirmation = await screen.findByRole("alertdialog", { name: "Delete Brand Profile" });
    const cancel = screen.getByRole("button", { name: "Cancel" });
    await waitFor(() => expect(cancel).toHaveFocus());

    expect(confirmation).toHaveAccessibleDescription("Permanent action.");
    await expectAxeClean(confirmation);

    fireEvent.keyDown(confirmation, { key: "Escape" });
    await waitFor(() =>
      expect(
        screen.queryByRole("alertdialog", { name: "Delete Brand Profile" }),
      ).not.toBeInTheDocument(),
    );
    expect(editor).toBeInTheDocument();
    await waitFor(() => expect(deleteTrigger).toHaveFocus());
  });

  it("renders NavigationDialogContent with accessible title, close button, and axe-core clean markup", async () => {
    function NavigationHarness() {
      const [open, setOpen] = React.useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Open menu
          </button>
          <CenterDialog open={open} onOpenChange={setOpen}>
            <NavigationDialogContent
              id="mobile-nav"
              title="Workspace navigation"
              closeLabel="Close navigation menu"
            >
              <nav aria-label="Mobile sections">
                <a href="#posts">Posts</a>
              </nav>
            </NavigationDialogContent>
          </CenterDialog>
        </>
      );
    }

    const { container } = render(<NavigationHarness />);
    const opener = screen.getByRole("button", { name: "Open menu" });
    const focusSpy = vi.spyOn(opener, "focus");

    opener.focus();
    fireEvent.click(opener);

    const dialog = await screen.findByRole("dialog", { name: "Workspace navigation" });
    expect(dialog).toHaveAttribute("id", "mobile-nav");
    expect(dialog).toHaveAttribute("data-navigation-panel");
    expect(dialog).toHaveAttribute("data-state", "open");
    await waitFor(() => expect(dialog).toHaveFocus());

    await expectAxeClean(container);

    fireEvent.click(screen.getByRole("button", { name: "Close navigation menu" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(opener).toHaveFocus();
    expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true });
  });

  it("arbitrates Escape across a nested confirmation, DropdownMenu, and Popover layers", async () => {
    function NestedStackHarness() {
      const [centerOpen, setCenterOpen] = React.useState(true);
      const [alertOpen, setAlertOpen] = React.useState(false);
      const [sideOpen, setSideOpen] = React.useState(false);

      return (
        <>
          <button type="button" onClick={() => setSideOpen(true)}>
            Open side drawer
          </button>
          <CenterDialog open={centerOpen} onOpenChange={setCenterOpen}>
            <CenterDialogContent>
              <CenterDialogHeader>
                <CenterDialogTitle>Parent editor</CenterDialogTitle>
              </CenterDialogHeader>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button type="button">Editor actions</Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent aria-label="Editor actions">
                  <DropdownMenuItem>Duplicate draft</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <Button type="button" onClick={() => setAlertOpen(true)}>
                Delete draft
              </Button>
              <DynamicIslandConfirm
                open={alertOpen}
                title="Delete draft?"
                description="This removes the draft."
                cancelLabel="Keep draft"
                confirmLabel="Confirm delete"
                onCancel={() => setAlertOpen(false)}
                onConfirm={() => setAlertOpen(false)}
              />
            </CenterDialogContent>
          </CenterDialog>
          <SideDialog open={sideOpen} onOpenChange={setSideOpen} title="Side drawer">
            <Popover>
              <PopoverTrigger asChild>
                <Button type="button">Open quick info</Button>
              </PopoverTrigger>
              <PopoverContent aria-label="Quick info">
                <button type="button">Popover action</button>
              </PopoverContent>
            </Popover>
          </SideDialog>
        </>
      );
    }

    render(<NestedStackHarness />);

    const menuTrigger = await screen.findByRole("button", { name: "Editor actions" });
    fireEvent.click(menuTrigger);
    const menuItem = await screen.findByRole("menuitem", { name: "Duplicate draft" });
    fireEvent.keyDown(menuItem, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    expect(screen.getByRole("dialog", { name: "Parent editor" })).toBeInTheDocument();
    expect(menuTrigger).toHaveFocus();

    const deleteButton = screen.getByRole("button", { name: "Delete draft" });
    deleteButton.focus();
    fireEvent.click(deleteButton);
    const alertDialog = await screen.findByRole("alertdialog", { name: "Delete draft?" });
    fireEvent.keyDown(alertDialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(screen.getByRole("dialog", { name: "Parent editor" })).toBeInTheDocument();
    expect(deleteButton).toHaveFocus();

    fireEvent.keyDown(screen.getByRole("dialog", { name: "Parent editor" }), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Open side drawer" }));
    const sideDialog = await screen.findByRole("dialog", { name: "Side drawer" });
    await waitFor(() => expect(sideDialog).toHaveFocus());
    const popoverTrigger = screen.getByRole("button", { name: "Open quick info" });
    popoverTrigger.focus();
    fireEvent.click(popoverTrigger);
    const popoverAction = await screen.findByRole("button", { name: "Popover action" });
    await waitFor(() => expect(popoverAction).toHaveFocus());

    fireEvent.keyDown(popoverAction, { key: "Escape" });
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Quick info" })).not.toBeInTheDocument(),
    );
    expect(sideDialog).toBeInTheDocument();
    await waitFor(() => expect(popoverTrigger).toHaveFocus());

    fireEvent.keyDown(popoverTrigger, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("supports caller onEscapeKeyDown and onInteractOutside dismissal guards on CenterDialogContent", async () => {
    const onEscapeKeyDown = vi.fn();
    const onInteractOutside = vi.fn();

    function GuardedDialog() {
      const [open, setOpen] = React.useState(true);
      const [busy, setBusy] = React.useState(true);
      return (
        <CenterDialog open={open} onOpenChange={setOpen}>
          <CenterDialogContent
            onEscapeKeyDown={(event) => {
              onEscapeKeyDown(event);
              if (busy) event.preventDefault();
            }}
            onInteractOutside={(event) => {
              onInteractOutside(event);
              if (busy) event.preventDefault();
            }}
          >
            <CenterDialogHeader>
              <CenterDialogTitle>Guarded dialog</CenterDialogTitle>
            </CenterDialogHeader>
            <button type="button" onClick={() => setBusy(false)}>
              Finish work
            </button>
          </CenterDialogContent>
        </CenterDialog>
      );
    }

    render(<GuardedDialog />);
    const dialog = await screen.findByRole("dialog", { name: "Guarded dialog" });
    const backdrop = document.querySelector("[data-dialog-backdrop]");
    if (!(backdrop instanceof HTMLElement)) throw new Error("backdrop missing");

    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(onEscapeKeyDown).toHaveBeenCalledTimes(1);
    expect(onEscapeKeyDown.mock.calls[0]?.[0]).toBeInstanceOf(KeyboardEvent);
    expect(screen.getByRole("dialog", { name: "Guarded dialog" })).toBeInTheDocument();

    fireEvent.pointerDown(backdrop, { button: 0 });
    fireEvent.pointerUp(backdrop, { button: 0 });
    fireEvent.click(backdrop);
    expect(onInteractOutside).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("dialog", { name: "Guarded dialog" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Finish work" }));
    fireEvent.pointerDown(backdrop, { button: 0 });
    fireEvent.pointerUp(backdrop, { button: 0 });
    fireEvent.click(backdrop);
    expect(onInteractOutside).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("respects onCloseAutoFocus veto without restoring focus to the opener", async () => {
    function VetoCloseFocusDialog() {
      const [open, setOpen] = React.useState(false);
      return (
        <div>
          <button type="button" onClick={() => setOpen(true)}>
            Open veto dialog
          </button>
          <CenterDialog open={open} onOpenChange={setOpen}>
            <CenterDialogContent
              onCloseAutoFocus={(event) => {
                event.preventDefault();
              }}
            >
              <CenterDialogHeader>
                <CenterDialogTitle>Veto close focus</CenterDialogTitle>
              </CenterDialogHeader>
              <input aria-label="Field" />
            </CenterDialogContent>
          </CenterDialog>
        </div>
      );
    }

    render(<VetoCloseFocusDialog />);
    const opener = screen.getByRole("button", { name: "Open veto dialog" });
    opener.focus();
    fireEvent.click(opener);
    const input = await screen.findByLabelText("Field");
    await waitFor(() => expect(input).toHaveFocus());

    fireEvent.keyDown(input, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(opener).not.toHaveFocus();
  });

  it("keeps CenterDialog content ref stable across controlled parent re-renders", async () => {
    const refCalls: (HTMLDivElement | null)[] = [];
    const onRef = (node: HTMLDivElement | null) => {
      refCalls.push(node);
    };

    function ControlledFormDialog() {
      const [text, setText] = React.useState("");
      return (
        <CenterDialog open onOpenChange={() => undefined}>
          <CenterDialogContent ref={onRef}>
            <CenterDialogHeader>
              <CenterDialogTitle>Form dialog</CenterDialogTitle>
            </CenterDialogHeader>
            <input
              aria-label="Queue name"
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
          </CenterDialogContent>
        </CenterDialog>
      );
    }

    render(<ControlledFormDialog />);
    const input = await screen.findByLabelText("Queue name");
    const callsAfterMount = refCalls.length;

    fireEvent.change(input, { target: { value: "A" } });
    fireEvent.change(input, { target: { value: "AB" } });
    fireEvent.change(input, { target: { value: "ABC" } });

    expect(refCalls.slice(callsAfterMount)).toEqual([]);
    expect(refCalls.at(-1)).toBe(screen.getByRole("dialog", { name: "Form dialog" }));
  });
});
