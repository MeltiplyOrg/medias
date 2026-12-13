import { createFileRoute } from "@tanstack/react-router";

import { redirectToCanonicalSignIn } from "@/lib/redirects";

export const Route = createFileRoute("/sign-up")({
  beforeLoad: ({ location }) => {
    redirectToCanonicalSignIn(location.searchStr, location.hash);
  },
});
