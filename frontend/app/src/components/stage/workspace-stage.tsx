import { useEffect, useRef, useState } from "react";
import { StageCamera } from "@medias/ui/stage-camera";
import { cn } from "@medias/ui/utils";
import { useI18n } from "@/lib/i18n";
import { STAGE_DATA, STAGE_FRAME_NAME, STAGE_READY, type StageData } from "@/lib/stage-frame";

export type StageView = "posts" | "channels" | "members";

export interface StageAccount {
  name: string;
  email: string;
}

const PATHS: Record<StageView, string> = {
  posts: "/posts",
  channels: "/channels",
  members: "/settings?section=administration",
};

function useStageFrame({ workspace, name, email, path }: StageData) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const listen = (event: MessageEvent) => {
      if (event.source !== frameRef.current?.contentWindow) return;
      if (event.origin === window.location.origin && event.data === STAGE_READY) setReady(true);
    };
    window.addEventListener("message", listen);
    return () => window.removeEventListener("message", listen);
  }, []);
  useEffect(() => {
    if (!ready) return;
    frameRef.current?.contentWindow?.postMessage(
      { type: STAGE_DATA, data: { workspace, name, email, path } },
      window.location.origin,
    );
  }, [ready, workspace, name, email, path]);
  return frameRef;
}

export function WorkspaceStage({
  spot,
  workspace,
  account,
  view = "posts",
  covered = false,
  children,
}: {
  spot: string | null;
  workspace: string;
  account: StageAccount;
  view?: StageView;
  covered?: boolean;
  children?: React.ReactNode;
}) {
  const { t } = useI18n();
  const frameRef = useStageFrame({
    workspace,
    name: account.name || t("Creator"),
    email: account.email || "you@example.com",
    path: PATHS[view],
  });
  return (
    <StageCamera spot={spot}>
      <div className="relative">
        <iframe
          ref={frameRef}
          name={STAGE_FRAME_NAME}
          src="/posts"
          title="Medias"
          tabIndex={-1}
          className={cn(
            "pointer-events-none block h-180 w-320 rounded-card border border-line bg-surface shadow-overlay transition-opacity duration-500 motion-reduce:transition-none",
            covered && "opacity-40",
          )}
        />
        {children}
      </div>
    </StageCamera>
  );
}
