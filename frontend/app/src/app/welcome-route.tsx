import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { StandalonePage, StandalonePanel } from "@medias/ui/standalone-page";
import { AppProviders } from "@/app/providers";
import { AuthBoundary } from "@/components/auth/auth-boundary";
import { RequireAuth } from "@/components/auth/require-auth";
import { ReadyScreen } from "@/components/onboarding/ready-screen";
import { SetupProgress } from "@/components/stage/setup-progress";
import { useStageRoom } from "@/components/stage/use-stage-room";
import { WorkspaceStage, type StageView } from "@/components/stage/workspace-stage";
import { useWorkspace, WorkspaceProvider } from "@/context/workspace.context";
import { useI18n } from "@/lib/i18n";

function Welcome() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { workspaceName, user } = useWorkspace();
  const [preview, setPreview] = useState<StageView | null>(null);
  const stageRoom = useStageRoom();
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus({ preventScroll: true }), []);
  return (
    <StandalonePage
      stage={
        stageRoom && (
          <WorkspaceStage
            spot={preview ? null : "workspace"}
            workspace={workspaceName ?? t("Workspace")}
            account={{ name: user?.name ?? "", email: user?.email ?? "" }}
            view={preview ?? "posts"}
          />
        )
      }
    >
      <StandalonePanel
        size="lg"
        titleRef={headingRef}
        eyebrow={<SetupProgress path="signup" current={3} />}
        title={t("You're ready")}
        description={t("Neither setup step is required.")}
      >
        <ReadyScreen
          pending={false}
          onPreview={setPreview}
          onDone={(href) => void navigate({ href, replace: true })}
        />
      </StandalonePanel>
    </StandalonePage>
  );
}

export default function WelcomeRoute(): React.ReactElement {
  return (
    <AuthBoundary standalone>
      <AppProviders>
        <RequireAuth>
          <WorkspaceProvider>
            <Welcome />
          </WorkspaceProvider>
        </RequireAuth>
      </AppProviders>
    </AuthBoundary>
  );
}
