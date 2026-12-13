import React, { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Button } from "@meltiply/ui/button";
import { Input } from "@meltiply/ui/input";
import { useI18n } from "@/lib/i18n";

interface PasswordFieldProps {
  autoComplete: string;
  disabled: boolean;
  error?: string | null;
  id: string;
  label: string;
  maxLength?: number;
  minLength?: number;
  onChange: (value: string) => void;
  onInvalid?: () => void;
  required?: boolean;
  value: string;
}

export function PasswordField({
  autoComplete,
  disabled,
  error,
  id,
  label,
  maxLength,
  minLength,
  onChange,
  onInvalid,
  required,
  value,
}: PasswordFieldProps): React.ReactElement {
  const { t } = useI18n();
  const [visible, setVisible] = useState(false);
  const errorId = error ? `${id}-error` : undefined;
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="text-sm font-medium text-ink">
        {label}
      </label>
      <div className="relative">
        <Input
          id={id}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          minLength={minLength}
          maxLength={maxLength}
          required={required}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onInvalid={onInvalid}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={errorId}
          className="pr-11"
        />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="absolute top-1/2 right-1 size-7 -translate-y-1/2 pointer-coarse:size-9"
          aria-label={visible ? t("Hide password") : t("Show password")}
          aria-pressed={visible}
          aria-controls={id}
          disabled={disabled}
          onClick={() => setVisible((current) => !current)}
        >
          {visible ? (
            <EyeOff className="size-4" aria-hidden="true" />
          ) : (
            <Eye className="size-4" aria-hidden="true" />
          )}
        </Button>
      </div>
      {error && (
        <p id={errorId} className="text-xs text-red">
          {error}
        </p>
      )}
    </div>
  );
}
