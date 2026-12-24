import {
  AccountWindow,
  FactorWindow,
  MailWindow,
  SecretWindow,
} from "@/components/stage/stage-windows";
import { WorkspaceStage } from "@/components/stage/workspace-stage";
import { useI18n } from "@/lib/i18n";

export interface SignInStageProps {
  mode: string;
  step: number;
  focused: string;
  name: string;
  email: string;
  workspaceName: string;
  secretLength: number;
  code: string;
  backup: boolean;
}

const COVERING: ReadonlySet<string> = new Set(["secret", "mail", "factor"]);

function naming(mode: string): boolean {
  return mode === "setup" || mode === "signup";
}

function spotFor({ mode, step, focused }: SignInStageProps): string | null {
  if (naming(mode)) return ["profile", "workspace", "secret"][step] ?? null;
  if (mode === "verify" || mode === "recovery") return "mail";
  if (mode === "factor") return "factor";
  return focused === "auth-email" ? "profile" : null;
}

export function SignInStage(props: SignInStageProps) {
  const { t } = useI18n();
  const { mode, step, name, email } = props;
  const account = { name: name.trim() || (email.split("@")[0] ?? ""), email };
  return (
    <WorkspaceStage
      spot={spotFor(props)}
      workspace={(naming(mode) && props.workspaceName) || t("Workspace")}
      account={account}
      covered={COVERING.has(spotFor(props) ?? "")}
    >
      {(naming(mode) ? step === 0 : spotFor(props) === "profile") && (
        <AccountWindow account={account} />
      )}
      {mode === "setup" && step === 2 && <SecretWindow length={props.secretLength} />}
      {mode === "verify" && <MailWindow subject={t("Verify your email")} email={email} />}
      {mode === "recovery" && <MailWindow subject={t("Reset your password")} email={email} />}
      {mode === "factor" && <FactorWindow code={props.code} backup={props.backup} />}
    </WorkspaceStage>
  );
}
