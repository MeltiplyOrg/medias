import { createFileRoute } from "@tanstack/react-router";

import { redirectToBillingSettings } from "@/lib/redirects";

export const Route = createFileRoute("/_authenticated/settings/billing")({
  beforeLoad: redirectToBillingSettings,
});
