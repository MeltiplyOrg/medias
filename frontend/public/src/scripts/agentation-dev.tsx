import { createRoot } from "react-dom/client";
import { lazy, Suspense } from "react";

import { copyText } from "@medias/ui/copy-text";
import { toast } from "@medias/ui/toast";

const LazyAgentation = lazy(async () => {
  const { Agentation } = await import("agentation");
  return { default: Agentation };
});

const hostAttribute = "data-agentation-dev";

function AgentationDev() {
  return (
    <Suspense fallback={null}>
      <LazyAgentation
        copyToClipboard={false}
        onCopy={(markdown) => {
          void copyText(markdown)
            .then(() =>
              toast("Feedback copied to clipboard", {
                description: "Paste it into an issue or message to share it.",
                variant: "success",
              }),
            )
            .catch((error: unknown) => {
              console.error("Failed to copy feedback to clipboard:", error);
              toast("Could not copy feedback", {
                description: "Clipboard access failed — select the text and copy it manually.",
                variant: "error",
              });
            });
        }}
      />
    </Suspense>
  );
}

export function mountAgentationDev(): void {
  if (document.querySelector(`[${hostAttribute}]`)) return;
  const host = document.createElement("div");
  host.toggleAttribute(hostAttribute, true);
  document.body.append(host);
  createRoot(host).render(<AgentationDev />);
}

document.addEventListener("astro:page-load", mountAgentationDev);
mountAgentationDev();
