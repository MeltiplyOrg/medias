import { createFileRoute } from "@tanstack/react-router";

import { redirectToSignUp } from "@/lib/redirects";

export const Route = createFileRoute("/sign-up")({
  beforeLoad: ({ location }) => {
    redirectToSignUp(location.searchStr, location.hash);
  },
});
