import { useCallback, useRef, type ReactNode } from "react";
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from "@ui-sdk/react/alert-dialog";
import { Trash2, type LucideIcon } from "lucide-react";
import { Button } from "./button";
import { DynamicIslandContent } from "./dynamic-island";
import { useDialogOpenerFocus } from "./dialog-opener-focus";
import { renderOpenDiv } from "../primitives/state-render";

export interface DynamicIslandConfirmProps {
  open: boolean;
  title: ReactNode;
  description: ReactNode;
  cancelLabel: ReactNode;
  confirmLabel: ReactNode;
  icon?: LucideIcon;
  extraAction?: { label: ReactNode; onSelect: () => void };
  busy?: boolean;
  confirmDisabled?: boolean;
  children?: ReactNode;
  onCancel: () => void;
  onConfirm: () => void;
  onClosed?: () => void;
}

function ConfirmActions({
  cancelLabel,
  confirmLabel,
  extraAction,
  busy,
  confirmDisabled,
  onConfirm,
}: Pick<
  DynamicIslandConfirmProps,
  "cancelLabel" | "confirmLabel" | "confirmDisabled" | "extraAction" | "onConfirm"
> & {
  busy: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <AlertDialogClose
        data-alert-dialog-cancel=""
        disabled={busy}
        render={<Button variant="island-tint" size="default" className="flex-1" />}
      >
        {cancelLabel}
      </AlertDialogClose>
      {extraAction && (
        <Button
          variant="island-solid"
          size="default"
          disabled={busy}
          className="flex-1"
          onClick={extraAction.onSelect}
        >
          {extraAction.label}
        </Button>
      )}
      <Button
        variant="destructive"
        size="default"
        disabled={busy || confirmDisabled}
        className="flex-1 rounded-full focus-visible:ring-offset-island"
        onClick={onConfirm}
      >
        {confirmLabel}
      </Button>
    </div>
  );
}

function ConfirmHeader({
  title,
  description,
  icon: Icon,
}: Pick<DynamicIslandConfirmProps, "title" | "description"> & { icon: LucideIcon }) {
  return (
    <div className="flex flex-col items-center gap-2 text-center">
      <span
        aria-hidden="true"
        className="flex size-12 shrink-0 items-center justify-center rounded-full bg-destructive text-destructive-foreground transition duration-300 ease-out starting:scale-50 starting:opacity-0 motion-reduce:transition-none"
      >
        <Icon className="size-6" />
      </span>
      <AlertDialogTitle className="text-base font-semibold text-island-ink">
        {title}
      </AlertDialogTitle>
      <AlertDialogDescription className="text-sm leading-snug text-island-ink/65">
        {description}
      </AlertDialogDescription>
    </div>
  );
}

export function DynamicIslandConfirm({
  open,
  title,
  description,
  cancelLabel,
  confirmLabel,
  icon: Icon = Trash2,
  extraAction,
  busy = false,
  confirmDisabled,
  children,
  onCancel,
  onConfirm,
  onClosed,
}: DynamicIslandConfirmProps) {
  const contentRef = useRef<HTMLDivElement | null>(null);
  const findCancel = useCallback(
    () => contentRef.current?.querySelector<HTMLElement>("[data-alert-dialog-cancel]") ?? null,
    [],
  );
  const { captureOpener, initialFocus, finalFocus } = useDialogOpenerFocus({
    defaultInitialFocus: findCancel,
    contentRef,
  });
  const attach = useCallback(
    (node: HTMLDivElement | null) => {
      captureOpener(node);
      contentRef.current = node;
    },
    [captureOpener],
  );
  const cancel = () => {
    if (!busy) onCancel();
  };

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => !next && cancel()}
      onOpenChangeComplete={(next) => !next && onClosed?.()}
      container={typeof document === "undefined" ? undefined : document.body}
    >
      <AlertDialogBackdrop
        render={renderOpenDiv}
        className="fixed inset-0 z-30 m-0 size-full"
        onPointerUp={(event) => event.button === 0 && cancel()}
      />
      <AlertDialogContent
        inline
        ref={attach}
        initialFocus={initialFocus}
        finalFocus={finalFocus}
        render={renderOpenDiv}
        data-lenis-prevent=""
        className="w-96 max-w-full outline-none"
      >
        <DynamicIslandContent arrives={false}>
          <div className="flex max-h-[calc(100dvh-6rem)] flex-col gap-4 overflow-y-auto overscroll-contain p-5">
            <ConfirmHeader title={title} description={description} icon={Icon} />
            {children}
            <ConfirmActions
              cancelLabel={cancelLabel}
              confirmLabel={confirmLabel}
              extraAction={extraAction}
              busy={busy}
              confirmDisabled={confirmDisabled}
              onConfirm={onConfirm}
            />
          </div>
        </DynamicIslandContent>
      </AlertDialogContent>
    </AlertDialog>
  );
}
