import { toast as dingToast } from "@yusufceng1z/ding-react";

export { Toaster } from "./src/components/ui/toast";

export type ToastVariant = "default" | "success" | "error" | "warning" | "info" | "loading";

export interface ToastPatch {
  title?: string;
  description?: string;
  variant?: ToastVariant;
  progress?: number | null;
}

export interface ToastAction {
  label: string;
  onClick: () => void | ToastPatch | Promise<void>;
}

export interface ToastOptions {
  description?: string;
  variant?: ToastVariant;
  action?: ToastAction;
  progress?: number;
}

type DingToastType = "success" | "error" | "warning" | "info" | "loading";
type DingToastPatch = Parameters<typeof dingToast.update>[1];

function toastType(variant: ToastVariant): DingToastType {
  return variant === "default" ? "info" : variant;
}

function normalizeTitle(title: string): string {
  const trimmed = title.trimEnd();
  return trimmed.length > 1 && trimmed.endsWith(".") && !trimmed.endsWith("..")
    ? trimmed.slice(0, -1)
    : trimmed;
}

function dingPatch(patch: ToastPatch): DingToastPatch {
  return {
    title: patch.title === undefined ? undefined : normalizeTitle(patch.title),
    description: patch.description,
    type: patch.variant === undefined ? undefined : toastType(patch.variant),
    progress: patch.progress,
  };
}

function isPromise(result: void | ToastPatch | Promise<void>): result is Promise<void> {
  return (
    typeof result === "object" &&
    result !== null &&
    "then" in result &&
    typeof result.then === "function"
  );
}

function actionResult(result: void | ToastPatch | Promise<void>) {
  if (isPromise(result)) return result;
  return result === undefined ? result : dingPatch(result);
}

function dingAction(action: ToastAction) {
  return {
    label: action.label,
    onClick: () => actionResult(action.onClick()),
  };
}

function showToast(title: string, options: ToastOptions): string {
  const type = toastType(options.variant ?? "default");
  return dingToast[type](normalizeTitle(title), {
    description: options.description,
    action: options.action === undefined ? undefined : dingAction(options.action),
    progress: options.progress,
  });
}

export const toast = Object.assign(showToast, {
  update(id: string, patch: ToastPatch): void {
    dingToast.update(id, dingPatch(patch));
  },
  dismiss(id?: string): void {
    dingToast.dismiss(id);
  },
});
