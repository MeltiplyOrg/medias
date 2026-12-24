import { Check, Mail } from "lucide-react";
import { BrandMark } from "@medias/ui/brand-mark";
import { cn } from "@medias/ui/utils";
import { AccountIdentity } from "@/components/layout/sidebar-account-menu";
import { useI18n } from "@/lib/i18n";
import type { StageAccount } from "./workspace-stage";
import { StageWindow } from "./stage-window";

const SECRET_LENGTH = 32;
const CODE_DIGITS = [0, 1, 2, 3, 4, 5] as const;

export function AccountWindow({ account }: { account: StageAccount }) {
  const { t } = useI18n();
  return (
    <StageWindow spot="profile" className="bottom-24 left-3 w-72">
      <AccountIdentity
        seed={account.email || account.name || "medias-user"}
        name={account.name || t("Creator")}
        email={account.email || "you@example.com"}
      />
    </StageWindow>
  );
}

export function SecretWindow({ length }: { length: number }) {
  return (
    <StageWindow spot="secret" title={".env"} className="top-56 left-136 w-112">
      <p className="flex items-center gap-2 font-mono text-sm">
        <span className="min-w-0 break-all">
          <span className="text-ink-3">{"AUTH_SETUP_SECRET="}</span>
          {"•".repeat(Math.min(length, SECRET_LENGTH))}
          <span className="ml-px inline-block h-4 w-px translate-y-0.5 bg-accent" />
        </span>
        <Check
          className={cn(
            "ml-auto size-4 shrink-0 text-green transition duration-500 ease-(--ease-spring) motion-reduce:transition-none",
            length < SECRET_LENGTH && "scale-0 opacity-0",
          )}
        />
      </p>
    </StageWindow>
  );
}

export function MailWindow({ subject, email }: { subject: string; email: string }) {
  return (
    <StageWindow spot="mail" className="top-64 left-140 w-96">
      <div className="flex items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent-tint text-accent">
          <Mail className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-xs text-ink-3">
            <BrandMark className="size-3" />
            Medias
          </p>
          <p className="truncate text-sm font-semibold">{subject}</p>
          <p className="truncate text-xs text-ink-3">{email || "you@example.com"}</p>
        </div>
      </div>
    </StageWindow>
  );
}

export function FactorWindow({ code, backup }: { code: string; backup: boolean }) {
  const { t } = useI18n();
  return (
    <StageWindow
      spot="factor"
      title={backup ? t("Backup code") : t("Authenticator code")}
      className="top-56 left-150"
    >
      {backup ? (
        <p className="min-h-10 text-center font-mono text-xl tracking-widest">{code || "•••••"}</p>
      ) : (
        <p className="flex justify-center gap-2 font-mono text-xl">
          {CODE_DIGITS.map((index) => (
            <span
              key={index}
              className={cn(
                "flex h-11 w-9 items-center justify-center rounded-control border transition-colors",
                code.length === index ? "border-accent" : "border-line",
              )}
            >
              {code[index]}
            </span>
          ))}
        </p>
      )}
    </StageWindow>
  );
}

export function TerminalWindow({ approved }: { approved: boolean }) {
  return (
    <StageWindow spot="terminal" title="medias-cli" className="top-48 left-136 w-112">
      <div className="space-y-1.5 font-mono text-sm">
        <p>
          <span className="text-ink-3">$ </span>medias-cli auth login
        </p>
        <p className="text-ink-3">{"→ /device"}</p>
        {approved ? (
          <p className="flex items-center gap-2 text-green">
            <Check className="size-4" />
            medias-cli
          </p>
        ) : (
          <p className="text-lg font-semibold tracking-widest">
            ••••••
            <span className="ml-1 inline-block h-4 w-2 bg-accent" />
          </p>
        )}
      </div>
    </StageWindow>
  );
}
