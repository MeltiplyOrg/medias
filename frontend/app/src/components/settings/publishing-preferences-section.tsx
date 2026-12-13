import { errorMessage } from "@meltiply/domain";
import { isMailSenderAddress } from "@meltiply/domain/mail-content";
import React, { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";

import { useSessionScope } from "@/hooks/use-session-scope";
import { useI18n, type TranslationValues } from "@/lib/i18n";
import { ApiError } from "@/lib/api";
import {
  clearPublishingPreferenceDraft,
  readPublishingPreferenceDraft,
  savePublishingPreferenceDraft,
  settingsDraftKey,
  type PublishingPreferenceDraft,
} from "@/lib/settings-drafts";
import {
  useCurrentUser,
  usePublishingPreferences,
  useUpdatePublishingPreferences,
} from "@/lib/queries";
import { QueueTimezonePicker } from "@/components/posts/queue-timezone-picker";
import { toast } from "@meltiply/ui/toast";
import { Alert } from "@meltiply/ui/alert";
import { Button } from "@meltiply/ui/button";
import { MorphingText } from "@meltiply/ui/morphing-text";
import { Input } from "@meltiply/ui/input";
import { MeasuredSkeleton } from "@meltiply/ui/measured-skeleton";
import { Switch } from "@meltiply/ui/switch";
import { Textarea } from "@meltiply/ui/textarea";
import type {
  PublishingPreferences,
  PublishingPreferencesUpdate,
  SignatureTemplate,
} from "@/types";

const MAX_TEMPLATES = 10;

interface PreferenceValidationState {
  conflictNotice: string | null;
  key: string | null;
  validationActive: boolean;
}

function emptyPreferenceValidationState(key: string | null): PreferenceValidationState {
  return {
    conflictNotice: null,
    key,
    validationActive: false,
  };
}

type ValidationTarget =
  | { kind: "recipients" }
  | { kind: "recipient"; index: number }
  | { kind: "template-name"; templateId: string }
  | { kind: "template-body"; templateId: string };

interface ValidationIssue {
  message: string;
  target: ValidationTarget;
}

interface GroupedValidationIssues {
  recipientErrors: Record<number, string>;
  recipientsError: string | null;
  templateErrors: Record<string, string>;
}

function groupedValidationIssues(issues: readonly ValidationIssue[]): GroupedValidationIssues {
  const recipientErrors: Record<number, string> = {};
  const templateErrors: Record<string, string> = {};
  let recipientsError: string | null = null;
  for (const issue of issues) {
    if (issue.target.kind === "recipient") recipientErrors[issue.target.index] = issue.message;
    else if (issue.target.kind === "recipients") recipientsError = issue.message;
    else templateErrors[`${issue.target.templateId}.${issue.target.kind}`] = issue.message;
  }
  return { recipientErrors, recipientsError, templateErrors };
}

function validationElementId(target: ValidationTarget): string {
  switch (target.kind) {
    case "recipients":
      return "email-add-recipient";
    case "recipient":
      return `email-recipient-${target.index}`;
    case "template-name":
      return `signature-${target.templateId}-name`;
    case "template-body":
      return `signature-${target.templateId}-body`;
  }
}

function canonicalDraft(draft: PublishingPreferencesUpdate): PublishingPreferencesUpdate {
  return {
    notifications: {
      channels: {
        email: {
          enabled: draft.notifications.channels.email.enabled,
          recipients: [...draft.notifications.channels.email.recipients],
        },
      },
      events: {
        channel_disconnected: draft.notifications.events.channel_disconnected,
        publication_failed: draft.notifications.events.publication_failed,
      },
    },
    signature_templates: draft.signature_templates.map((template, position) => ({
      body: template.body,
      id: template.id,
      is_default: template.is_default,
      name: template.name,
      position,
    })),
    timezone: draft.timezone,
  };
}

function sameDraft(left: PublishingPreferencesUpdate, right: PublishingPreferencesUpdate): boolean {
  return JSON.stringify(canonicalDraft(left)) === JSON.stringify(canonicalDraft(right));
}

const signaturePlaceholderPattern = /\{([^{}]+)\}/g;
const supportedSignaturePlaceholders = new Set(["brand_profile", "channel", "platform"]);

function templateFieldId(template: Pick<SignatureTemplate, "id">, suffix: string): string {
  return `signature-${template.id}-${suffix}`;
}

function draftOf(data: PublishingPreferences | undefined): PublishingPreferencesUpdate | null {
  return data
    ? {
        notifications: data.notifications,
        signature_templates: data.signature_templates,
        timezone: data.timezone,
      }
    : null;
}

function validatePublishingDraft(
  draft: PublishingPreferencesUpdate,
  t: (message: string, values?: TranslationValues) => string,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const email = draft.notifications.channels.email;
  if (email.enabled) {
    if (email.recipients.length === 0) {
      issues.push({
        message: t("Add at least one recipient before enabling email."),
        target: { kind: "recipients" },
      });
    }
    email.recipients.forEach((recipient, index) => {
      const normalized = recipient.trim().toLowerCase();
      if (normalized.length === 0) {
        issues.push({
          message: t("Enter an email address for every recipient."),
          target: { kind: "recipient", index },
        });
      } else if (!isMailSenderAddress(normalized, true)) {
        issues.push({
          message: t("Use valid email recipients."),
          target: { kind: "recipient", index },
        });
      }
    });
  }
  if (draft.signature_templates.length > 0) {
    const defaults = draft.signature_templates.filter((template) => template.is_default).length;
    if (defaults !== 1) {
      issues.push({
        message: t("Choose exactly one default signature template."),
        target: { kind: "template-name", templateId: draft.signature_templates[0]?.id ?? "" },
      });
    }
  }
  for (const template of draft.signature_templates) {
    if (template.name.trim().length === 0 || template.name.trim().length > 80) {
      issues.push({
        message: t("Signature template names must be between 1 and 80 characters."),
        target: { kind: "template-name", templateId: template.id },
      });
    }
    if (template.body.trim().length === 0 || template.body.trim().length > 1_000) {
      issues.push({
        message: t("Signature template bodies must be between 1 and 1000 characters."),
        target: { kind: "template-body", templateId: template.id },
      });
    } else {
      for (const match of template.body.matchAll(signaturePlaceholderPattern)) {
        const placeholder = match[1];
        if (placeholder === undefined || !supportedSignaturePlaceholders.has(placeholder)) {
          issues.push({
            message: t("Unsupported signature placeholder: {placeholder}.", {
              placeholder: `{${match[1] ?? ""}}`,
            }),
            target: { kind: "template-body", templateId: template.id },
          });
        }
      }
    }
  }
  return issues;
}

function EmailRecipientRow({
  index,
  recipient,
  error,
  saving,
  onPatchRecipient,
  onRemoveRecipient,
}: {
  index: number;
  recipient: string;
  error: string | null;
  saving: boolean;
  onPatchRecipient: (index: number, recipient: string) => void;
  onRemoveRecipient: (index: number) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="flex items-end gap-2">
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <label htmlFor={`email-recipient-${index}`} className="text-xs font-medium text-ink-3">
          {t("Recipient {number}", { number: index + 1 })}
        </label>
        <Input
          id={`email-recipient-${index}`}
          type="email"
          autoComplete="email"
          inputMode="email"
          maxLength={254}
          value={recipient}
          aria-invalid={error !== null ? true : undefined}
          aria-describedby={error !== null ? `email-recipient-${index}-error` : undefined}
          disabled={saving}
          placeholder="name@example.com"
          onChange={(event) => onPatchRecipient(index, event.target.value)}
        />
        {error && (
          <p id={`email-recipient-${index}-error`} role="alert" className="text-xs text-red">
            {error}
          </p>
        )}
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={t("Remove recipient {number}", { number: index + 1 })}
        disabled={saving}
        onClick={() => onRemoveRecipient(index)}
      >
        <Trash2 className="size-4" />
      </Button>
    </div>
  );
}

interface EmailNotificationFieldProps {
  email: PublishingPreferencesUpdate["notifications"]["channels"]["email"];
  emailAvailable: boolean;
  recipientErrors: Record<number, string>;
  recipientsError: string | null;
  saving: boolean;
  onToggle: (checked: boolean) => void;
  onPatchRecipient: (index: number, recipient: string) => void;
  onRemoveRecipient: (index: number) => void;
  onAddRecipient: () => void;
}

function RecipientNormalizationNote(): React.ReactElement {
  const { t } = useI18n();
  return (
    <p className="text-xs leading-relaxed text-ink-3">
      {t(
        "Recipient addresses are trimmed, lowercased, and deduplicated; signature names and text are trimmed when saved.",
      )}
    </p>
  );
}

function EmailNotificationField({
  email,
  emailAvailable,
  recipientErrors,
  recipientsError,
  saving,
  onToggle,
  onPatchRecipient,
  onRemoveRecipient,
  onAddRecipient,
}: EmailNotificationFieldProps) {
  const { t } = useI18n();
  return (
    <div className="rounded-control border border-line p-3">
      <label className="flex min-h-11 items-center justify-between gap-4">
        <span className="text-sm">
          {t("Email")}
          <span className="block text-xs text-ink-3">
            {emailAvailable
              ? t("Send alerts to one or more email addresses.")
              : t("Email delivery is not configured for this installation.")}
          </span>
        </span>
        <Switch
          aria-label={t("Email notifications")}
          checked={emailAvailable && email.enabled}
          disabled={saving || !emailAvailable}
          onCheckedChange={onToggle}
        />
      </label>
      {emailAvailable && email.enabled && (
        <div className="mt-3 space-y-3 border-t border-line pt-3">
          <div>
            <p className="text-xs font-medium text-ink-3">{t("Email recipients")}</p>
            <p className="mt-1 text-xs text-ink-2">
              {t("The first recipient appears in To; the rest are blind-copied.")}
            </p>
          </div>
          {email.recipients.map((recipient, index) => (
            <EmailRecipientRow
              key={index}
              index={index}
              recipient={recipient}
              error={recipientErrors[index] ?? null}
              saving={saving}
              onPatchRecipient={onPatchRecipient}
              onRemoveRecipient={onRemoveRecipient}
            />
          ))}
          {email.recipients.length === 0 && (
            <p
              id="email-recipients-error"
              role={recipientsError ? "alert" : undefined}
              className={recipientsError ? "text-xs text-red" : "text-xs text-ink-2"}
            >
              {recipientsError ?? t("Add at least one recipient before enabling email.")}
            </p>
          )}
          <RecipientNormalizationNote />
          <Button
            id="email-add-recipient"
            type="button"
            variant="outline"
            aria-invalid={recipientsError ? true : undefined}
            aria-describedby={recipientsError ? "email-recipients-error" : undefined}
            size="sm"
            disabled={saving || email.recipients.length >= 20}
            onClick={onAddRecipient}
          >
            <Plus className="size-4" />
            {t("Add recipient")}
          </Button>
        </div>
      )}
    </div>
  );
}

function withEmailRecipients(
  current: PublishingPreferencesUpdate | null,
  updateRecipients: (recipients: readonly string[]) => string[],
): PublishingPreferencesUpdate | null {
  const email = current?.notifications.channels.email;
  if (current === null || !email) return current;
  return {
    ...current,
    notifications: {
      ...current.notifications,
      channels: {
        email: { ...email, recipients: updateRecipients(email.recipients) },
      },
    },
  };
}

function validationIssuesFor(
  validationActive: boolean,
  draft: PublishingPreferencesUpdate | null,
  t: (key: string) => string,
): ValidationIssue[] {
  return validationActive && draft !== null ? validatePublishingDraft(draft, t) : [];
}

function hasNotificationDeliveryWarning(
  draft: PublishingPreferencesUpdate,
  emailAvailable: boolean,
): boolean {
  return (
    Object.values(draft.notifications.events).some(Boolean) &&
    (!emailAvailable ||
      !draft.notifications.channels.email.enabled ||
      !draft.notifications.channels.email.recipients.some((recipient) =>
        isMailSenderAddress(recipient.trim().toLowerCase(), true),
      ))
  );
}

function TemplateFieldError({
  fieldId,
  message,
}: {
  fieldId: string;
  message: string | undefined;
}): React.ReactElement | null {
  if (!message) return null;
  return (
    <p id={`${fieldId}-error`} role="alert" className="text-xs text-red">
      {message}
    </p>
  );
}

function ConflictPreferencesAlert({
  active,
  notice,
  onReload,
}: {
  active: boolean;
  notice: string | null;
  onReload: () => void;
}): React.ReactElement | null {
  const { t } = useI18n();
  if (!active) return null;
  return (
    <Alert variant="warning" className="items-center justify-between gap-3">
      <span>
        {notice ??
          t(
            "Publishing preferences changed in another session. Review the latest version before saving your edits.",
          )}
      </span>
      <Button type="button" variant="outline" size="sm" onClick={onReload}>
        {t("Reload latest")}
      </Button>
    </Alert>
  );
}

function CustomTimezonePicker({
  hidden,
  value,
  saving,
  onChange,
}: {
  hidden: boolean;
  value: string;
  saving: boolean;
  onChange: (timezone: string) => void;
}): React.ReactElement | null {
  const { t } = useI18n();
  if (hidden) return null;
  return (
    <QueueTimezonePicker
      value={value}
      label={t("Publishing timezone")}
      disabled={saving}
      onChange={onChange}
    />
  );
}

function NotificationDeliveryWarningAlert({ show }: { show: boolean }): React.ReactElement | null {
  const { t } = useI18n();
  if (!show) return null;
  return (
    <Alert variant="warning">
      {t(
        "Notification events are on, but no delivery channel is ready. Enable email and add at least one valid recipient, or no email alerts will be delivered.",
      )}
    </Alert>
  );
}

function SavePreferencesFooter({
  canReset,
  conflictActive,
  dirty,
  saving,
  onReset,
  onSave,
}: {
  canReset: boolean;
  conflictActive: boolean;
  dirty: boolean;
  saving: boolean;
  onReset: () => void;
  onSave: () => void;
}): React.ReactElement {
  const { t, language } = useI18n();
  return (
    <div className="flex justify-end gap-2 border-t border-line pt-4">
      {canReset && (
        <Button type="button" variant="ghost" disabled={saving} onClick={onReset}>
          {t("Reset")}
        </Button>
      )}
      <Button type="button" disabled={saving || !dirty || conflictActive} onClick={onSave}>
        <MorphingText
          value={saving ? t("Saving…") : t("Save preferences")}
          locale={language}
          morphDigits={false}
        />
      </Button>
    </div>
  );
}

type PublishingDraftUpdater = (
  current: PublishingPreferencesUpdate | null,
) => PublishingPreferencesUpdate | null;

function useScopedPublishingPreferenceDraft(
  scope: ReturnType<typeof useSessionScope>,
  data: PublishingPreferences | undefined,
) {
  const currentUser = useCurrentUser(scope);
  const draftWorkspaceId = scope.workspaceId ?? currentUser.data?.active_organization.id ?? null;
  const draftKey = settingsDraftKey({
    principalId: currentUser.data?.id ?? null,
    workspaceId: draftWorkspaceId,
  });
  const [draftState, setDraftState] = useState<{
    key: string | null;
    value: PublishingPreferenceDraft | null;
  }>(() => ({ key: draftKey, value: readPublishingPreferenceDraft(draftKey) }));
  const edited =
    draftState.key === draftKey ? draftState.value : readPublishingPreferenceDraft(draftKey);

  function clearStoredDraft() {
    clearPublishingPreferenceDraft(draftKey);
    setDraftState({ key: draftKey, value: null });
  }

  function setDraft(updater: PublishingDraftUpdater) {
    setDraftState((previous) => {
      const prior =
        previous.key === draftKey ? previous.value : readPublishingPreferenceDraft(draftKey);
      const base = prior?.value ?? draftOf(data);
      const next = updater(base);
      const server = draftOf(data);
      if (next === null || !data || server === null) return previous;
      if (sameDraft(next, server)) {
        clearPublishingPreferenceDraft(draftKey);
        return { key: draftKey, value: null };
      }
      const record = {
        baseUpdatedAt: prior?.baseUpdatedAt ?? data.updated_at,
        value: next,
      };
      savePublishingPreferenceDraft(draftKey, record);
      return { key: draftKey, value: record };
    });
  }

  return { clearStoredDraft, draftKey, edited, setDraft };
}

export function PublishingPreferencesSection(): React.ReactElement {
  const { t } = useI18n();
  const scope = useSessionScope();
  const query = usePublishingPreferences(scope);
  const update = useUpdatePublishingPreferences(scope);
  const { clearStoredDraft, draftKey, edited, setDraft } = useScopedPublishingPreferenceDraft(
    scope,
    query.data,
  );
  const [saving, setSaving] = useState(false);
  const [validationState, setValidationState] = useState(() =>
    emptyPreferenceValidationState(draftKey),
  );
  const validation =
    validationState.key === draftKey ? validationState : emptyPreferenceValidationState(draftKey);
  const { conflictNotice } = validation;
  const browserTimeZone = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone, []);
  const serverDraft = draftOf(query.data);
  const draft: PublishingPreferencesUpdate | null = edited?.value ?? serverDraft;
  const validationIssues = validationIssuesFor(validation.validationActive, draft, t);
  const { recipientErrors, recipientsError, templateErrors } =
    groupedValidationIssues(validationIssues);
  const dirty = edited !== null && serverDraft !== null && !sameDraft(edited.value, serverDraft);
  const versionConflict =
    edited !== null && query.data !== undefined && edited.baseUpdatedAt !== query.data.updated_at;
  const conflictActive = versionConflict || conflictNotice !== null;

  function patchValidation(patch: Partial<Omit<PreferenceValidationState, "key">>) {
    setValidationState((current) => ({
      ...(current.key === draftKey ? current : emptyPreferenceValidationState(draftKey)),
      ...patch,
      key: draftKey,
    }));
  }

  function clearDraft() {
    clearStoredDraft();
    patchValidation({ conflictNotice: null, validationActive: false });
  }

  if (query.error) {
    return <Alert variant="destructive">{t("Publishing preferences could not be loaded.")}</Alert>;
  }
  if (query.isPending || draft === null) {
    return (
      <MeasuredSkeleton
        label={t("Loading publishing preferences…")}
        sample={
          <div className="space-y-4">
            <div className="h-24 rounded-card border border-line bg-surface p-4">
              <span className="block h-4 w-44 rounded-chip bg-muted" />
              <span className="mt-3 block h-3 w-64 max-w-full rounded-chip bg-muted" />
            </div>
            <div className="h-40 rounded-card border border-line bg-surface p-4">
              <span className="block h-4 w-52 rounded-chip bg-muted" />
              <span className="mt-3 block h-3 w-72 max-w-full rounded-chip bg-muted" />
              <span className="mt-5 block h-16 rounded-control bg-muted" />
            </div>
          </div>
        }
      />
    );
  }

  const emailAvailable = query.data?.email_available ?? false;
  const usesDeviceTimeZone = draft.timezone === null;
  const displayTimeZone = draft.timezone ?? browserTimeZone;

  function patchTemplate(index: number, patch: Partial<SignatureTemplate>) {
    setDraft((current) =>
      current === null
        ? current
        : {
            ...current,
            signature_templates: current.signature_templates.map((template, position) =>
              position === index ? { ...template, ...patch } : template,
            ),
          },
    );
  }

  function moveTemplate(index: number, direction: -1 | 1) {
    setDraft((current) => {
      if (current === null) return current;
      const target = index + direction;
      if (target < 0 || target >= current.signature_templates.length) return current;
      const templates = [...current.signature_templates];
      const [moved] = templates.splice(index, 1);
      if (!moved) return current;
      templates.splice(target, 0, moved);
      return { ...current, signature_templates: templates };
    });
  }

  function removeTemplate(index: number) {
    setDraft((current) => {
      if (current === null) return current;
      const removed = current.signature_templates[index];
      const templates = current.signature_templates.filter((_, position) => position !== index);
      if (removed?.is_default && templates[0]) {
        templates[0] = { ...templates[0], is_default: true };
      }
      return { ...current, signature_templates: templates };
    });
  }

  function addTemplate() {
    setDraft((current) => {
      if (current === null || current.signature_templates.length >= MAX_TEMPLATES) return current;
      const template: SignatureTemplate = {
        body: "",
        id: crypto.randomUUID(),
        is_default: current.signature_templates.length === 0,
        name: "",
        position: current.signature_templates.length,
      };
      return { ...current, signature_templates: [...current.signature_templates, template] };
    });
  }

  function addRecipient() {
    setDraft((current) => {
      const email = current?.notifications.channels.email;
      if (current === null || !email || email.recipients.length >= 20) return current;
      return {
        ...current,
        notifications: {
          ...current.notifications,
          channels: { email: { ...email, recipients: [...email.recipients, ""] } },
        },
      };
    });
  }

  function patchRecipient(index: number, recipient: string) {
    setDraft((current) =>
      withEmailRecipients(current, (recipients) =>
        recipients.map((value, position) => (position === index ? recipient : value)),
      ),
    );
  }

  function removeRecipient(index: number) {
    setDraft((current) =>
      withEmailRecipients(current, (recipients) =>
        recipients.filter((_, position) => position !== index),
      ),
    );
  }

  function presentValidationIssues(issues: readonly ValidationIssue[]) {
    const first = issues[0];
    if (!first) return;
    patchValidation({ validationActive: true });
    document.getElementById(validationElementId(first.target))?.focus();
    toast(first.message, { description: first.message, variant: "error" });
  }

  async function save() {
    if (draft === null || saving || !dirty || conflictActive) return;
    const email = draft.notifications.channels.email;
    const issues = validatePublishingDraft(draft, t);
    if (issues.length > 0) {
      presentValidationIssues(issues);
      return;
    }
    patchValidation({ conflictNotice: null, validationActive: false });
    setSaving(true);
    try {
      const templates = draft.signature_templates.map((template, position) => ({
        ...template,
        position,
      }));
      const expectedUpdatedAt = edited?.baseUpdatedAt ?? query.data?.updated_at;
      if (!expectedUpdatedAt) return;
      await update.mutateAsync({
        expectedUpdatedAt,
        input: {
          notifications: {
            ...draft.notifications,
            channels: {
              email: {
                enabled: emailAvailable ? email.enabled : false,
                recipients: email.enabled
                  ? email.recipients
                  : email.recipients.filter((recipient) => recipient.trim().length > 0),
              },
            },
          },
          signature_templates: templates,
          timezone: draft.timezone,
        },
      });
      clearDraft();
      toast(t("Publishing preferences saved"), {
        description: t("Scheduling and displayed dates now use these choices."),
        variant: "success",
      });
    } catch (cause) {
      const message = errorMessage(cause, t("Try again in a moment."));
      if (cause instanceof ApiError && cause.status === 409) {
        patchValidation({ conflictNotice: message });
      } else {
        toast(t("Publishing preferences could not be saved"), {
          description: message,
          variant: "error",
        });
      }
    } finally {
      setSaving(false);
    }
  }

  const notificationDeliveryWarning = hasNotificationDeliveryWarning(draft, emailAvailable);

  return (
    <section className="space-y-8" aria-label={t("Publishing preferences")}>
      <ConflictPreferencesAlert
        active={conflictActive}
        notice={conflictNotice}
        onReload={() => {
          clearDraft();
          void query.refetch();
        }}
      />
      <div className="space-y-4">
        <div>
          <h2 className="text-(length:--font-size-ui) font-semibold">{t("Publishing timezone")}</h2>
          <p className="mt-1 text-xs leading-relaxed text-ink-2">
            {t(
              "New schedules interpret wall-clock input in this timezone. Existing schedules keep their stored instant.",
            )}
          </p>
        </div>
        <label className="flex min-h-11 items-center justify-between gap-4 rounded-control border border-line px-3 py-2">
          <span className="text-sm">{t("Use this device's timezone")}</span>
          <Switch
            aria-label={t("Use this device's timezone")}
            checked={usesDeviceTimeZone}
            onCheckedChange={(checked) =>
              setDraft((current) =>
                current === null
                  ? current
                  : { ...current, timezone: checked ? null : displayTimeZone },
              )
            }
          />
        </label>
        <CustomTimezonePicker
          hidden={usesDeviceTimeZone}
          value={displayTimeZone}
          saving={saving}
          onChange={(timezone) =>
            setDraft((current) => (current === null ? current : { ...current, timezone }))
          }
        />
        <p className="text-xs text-ink-3">
          {t(
            "Spring-forward gaps move forward by the missing hour; repeated fall-back times use the earlier occurrence.",
          )}
        </p>
      </div>

      <div className="space-y-4 border-t border-line pt-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-(length:--font-size-ui) font-semibold">{t("Signatures")}</h2>
            <p className="mt-1 text-xs leading-relaxed text-ink-2">
              {t(
                "Signatures are appended to new Posts. Use {brand_profile}, {platform}, and {channel} placeholders; saved Posts keep the signature they stored.",
              )}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={saving || draft.signature_templates.length >= MAX_TEMPLATES}
            onClick={addTemplate}
          >
            <Plus className="size-4" />
            {t("Add signature")}
          </Button>
        </div>
        {draft.signature_templates.length === 0 ? (
          <p className="text-sm text-ink-3">{t("No signatures configured.")}</p>
        ) : (
          <ol className="space-y-4">
            {draft.signature_templates.map((template, index) => (
              <li
                key={template.id}
                className="space-y-3 rounded-card border border-line bg-surface p-4"
              >
                <div className="flex flex-wrap items-end gap-3">
                  <div className="flex min-w-48 flex-1 flex-col gap-1.5">
                    <label
                      htmlFor={templateFieldId(template, "name")}
                      className="text-xs font-medium text-ink-3"
                    >
                      {t("Template name")}
                    </label>
                    <Input
                      id={templateFieldId(template, "name")}
                      value={template.name}
                      maxLength={80}
                      aria-invalid={
                        templateErrors[`${template.id}.template-name`] ? true : undefined
                      }
                      aria-describedby={
                        templateErrors[`${template.id}.template-name`]
                          ? `${templateFieldId(template, "name")}-error`
                          : undefined
                      }
                      disabled={saving}
                      onChange={(event) => patchTemplate(index, { name: event.target.value })}
                    />
                    <TemplateFieldError
                      fieldId={templateFieldId(template, "name")}
                      message={templateErrors[`${template.id}.template-name`]}
                    />
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant={template.is_default ? "secondary" : "outline"}
                    aria-pressed={template.is_default}
                    disabled={saving}
                    onClick={() =>
                      setDraft((current) =>
                        current === null
                          ? current
                          : {
                              ...current,
                              signature_templates: current.signature_templates.map(
                                (candidate, position) => ({
                                  ...candidate,
                                  is_default: position === index,
                                }),
                              ),
                            },
                      )
                    }
                  >
                    {t("Default")}
                  </Button>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={t("Move signature up")}
                      disabled={saving || index === 0}
                      onClick={() => moveTemplate(index, -1)}
                    >
                      <ArrowUp className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={t("Move signature down")}
                      disabled={saving || index === draft.signature_templates.length - 1}
                      onClick={() => moveTemplate(index, 1)}
                    >
                      <ArrowDown className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={t("Delete signature")}
                      disabled={saving}
                      onClick={() => removeTemplate(index)}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor={templateFieldId(template, "body")}
                    className="text-xs font-medium text-ink-3"
                  >
                    {t("Signature text")}
                  </label>
                  <Textarea
                    id={templateFieldId(template, "body")}
                    value={template.body}
                    maxLength={1000}
                    rows={3}
                    aria-invalid={templateErrors[`${template.id}.template-body`] ? true : undefined}
                    aria-describedby={
                      templateErrors[`${template.id}.template-body`]
                        ? `${templateFieldId(template, "body")}-error`
                        : undefined
                    }
                    disabled={saving}
                    placeholder={t("Follow {brand_profile} on {platform}: {channel}")}
                    onChange={(event) => patchTemplate(index, { body: event.target.value })}
                  />
                  <TemplateFieldError
                    fieldId={templateFieldId(template, "body")}
                    message={templateErrors[`${template.id}.template-body`]}
                  />
                  <span className="self-end text-(length:--font-size-micro) text-ink-3">
                    {template.body.length}/1000
                  </span>
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>

      <div className="space-y-4 border-t border-line pt-6">
        <div>
          <h2 className="text-(length:--font-size-ui) font-semibold">{t("Notifications")}</h2>
          <p className="mt-1 text-xs leading-relaxed text-ink-2">
            {t(
              "Delivery is durable and retried. An untouched installation sends nothing until you enable an event.",
            )}
          </p>
        </div>
        <div className="space-y-2">
          {(
            [
              ["publication_failed", t("Publication failed")],
              ["channel_disconnected", t("Channel needs reconnecting")],
            ] as const
          ).map(([event, label]) => (
            <label
              key={event}
              className="flex min-h-11 items-center justify-between gap-4 rounded-control border border-line px-3 py-2"
            >
              <span className="text-sm">{label}</span>
              <Switch
                aria-label={label}
                checked={draft.notifications.events[event]}
                disabled={saving}
                onCheckedChange={(checked) =>
                  setDraft((current) =>
                    current === null
                      ? current
                      : {
                          ...current,
                          notifications: {
                            ...current.notifications,
                            events: { ...current.notifications.events, [event]: checked },
                          },
                        },
                  )
                }
              />
            </label>
          ))}
          <EmailNotificationField
            email={draft.notifications.channels.email}
            emailAvailable={emailAvailable}
            recipientErrors={recipientErrors}
            recipientsError={recipientsError}
            saving={saving}
            onToggle={(checked) =>
              setDraft((current) =>
                current === null
                  ? current
                  : {
                      ...current,
                      notifications: {
                        ...current.notifications,
                        channels: {
                          email: {
                            ...current.notifications.channels.email,
                            enabled: checked,
                          },
                        },
                      },
                    },
              )
            }
            onPatchRecipient={(index, recipient) => patchRecipient(index, recipient)}
            onRemoveRecipient={(index) => removeRecipient(index)}
            onAddRecipient={addRecipient}
          />
          <NotificationDeliveryWarningAlert show={notificationDeliveryWarning} />
        </div>
      </div>

      <SavePreferencesFooter
        canReset={edited !== null}
        conflictActive={conflictActive}
        dirty={dirty}
        saving={saving}
        onReset={clearDraft}
        onSave={() => void save()}
      />
    </section>
  );
}
