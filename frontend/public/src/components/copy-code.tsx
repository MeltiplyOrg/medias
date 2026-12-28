import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@medias/ui/button";
import { copyText } from "@medias/ui/copy-text";

export function CopyCode() {
  const [copied, setCopied] = useState(false);
  const Icon = copied ? Check : Copy;

  return (
    <Button
      variant="ghost"
      size="icon"
      className="docs-code-copy"
      aria-label={copied ? "Copied" : "Copy code"}
      onPointerLeave={() => setCopied(false)}
      onBlur={() => setCopied(false)}
      onClick={(event) => {
        const code = event.currentTarget.closest(".docs-code")?.querySelector("pre")?.textContent;
        if (code) void copyText(code).then(() => setCopied(true));
      }}
    >
      <Icon className="size-4" aria-hidden="true" />
    </Button>
  );
}
