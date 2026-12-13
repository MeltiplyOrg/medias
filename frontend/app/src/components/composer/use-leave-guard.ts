import { useCallback, useEffect, useRef, useState } from "react";
import { deepEqual, useBlocker, type ShouldBlockFn } from "@tanstack/react-router";
import type { WorkspaceView } from "@/lib/navigation";

type Navigate = (view: WorkspaceView, options?: { search?: string }) => void;

export function useLeaveGuard({
  onNavigate,
  blocked,
  saveDraft,
}: {
  onNavigate: Navigate | undefined;
  blocked: boolean;
  saveDraft: () => Promise<boolean>;
}) {
  const [isSaving, setIsSaving] = useState(false);
  const blockedRef = useRef(blocked);
  const saveAndProceedRef = useRef(false);
  useEffect(() => {
    blockedRef.current = blocked;
  }, [blocked]);
  const shouldBlockFn = useCallback<ShouldBlockFn>(
    ({ current, next }) =>
      blockedRef.current &&
      (current.pathname !== next.pathname || !deepEqual(current.search, next.search)),
    [],
  );
  const enableBeforeUnload = useCallback(() => blockedRef.current, []);
  const blocker = useBlocker({
    shouldBlockFn,
    enableBeforeUnload,
    withResolver: true,
  });
  useEffect(() => {
    if (!blocked && blocker.status === "blocked" && !saveAndProceedRef.current) blocker.reset();
  }, [blocked, blocker]);

  const requestNavigate: Navigate = (view, options) => {
    onNavigate?.(view, options);
  };

  const proceed = () => {
    if (blocker.status === "blocked") blocker.proceed();
  };

  const cancel = () => {
    if (blocker.status === "blocked") blocker.reset();
  };

  const saveAndProceed = async () => {
    if (blocker.status !== "blocked" || isSaving) return false;
    setIsSaving(true);
    saveAndProceedRef.current = true;
    try {
      if (await saveDraft()) {
        blocker.proceed();
        return true;
      }
      blocker.reset();
      return false;
    } finally {
      saveAndProceedRef.current = false;
      setIsSaving(false);
    }
  };

  return {
    isOpen: blocker.status === "blocked",
    isSaving,
    requestNavigate,
    proceed,
    cancel,
    saveAndProceed,
  };
}

export type LeaveGuard = ReturnType<typeof useLeaveGuard>;
