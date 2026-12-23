import type * as React from "react";
import { Input } from "@medias/ui/input";

type AuthFieldProps = React.ComponentProps<typeof Input> & {
  hint?: string;
  id: string;
  label: string;
};

export function AuthField({ hint, id, label, ...input }: AuthFieldProps): React.ReactElement {
  const hintId = hint ? `${id}-hint` : undefined;
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="text-sm font-medium text-ink">
        {label}
      </label>
      <Input id={id} aria-describedby={hintId} {...input} />
      {hint && (
        <p id={hintId} className="text-xs leading-relaxed text-ink-3">
          {hint}
        </p>
      )}
    </div>
  );
}
