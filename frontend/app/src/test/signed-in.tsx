import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { createAppQueryClient } from "@/app/query-client";

import { AppAuthProvider, useMeltiplyAuth } from "@/components/auth/auth-provider";
import { authSessionQueryKey } from "@/lib/auth-session";

export const signedInTestId = "signed-in";

function SignedIn({ children }: { children: React.ReactNode }) {
  const { isSignedIn } = useMeltiplyAuth();
  if (!isSignedIn) return null;
  return (
    <>
      <output data-testid={signedInTestId} />
      {children}
    </>
  );
}

export function createSignedInQueryClient(): QueryClient {
  const queryClient = createAppQueryClient();
  queryClient.setQueryData(authSessionQueryKey, {
    user: { id: "user-1", email: "user@example.com", name: "User" },
    session: {
      id: "session-1",
      userId: "user-1",
      expiresAt: new Date("2099-01-01T00:00:00.000Z"),
    },
  });
  return queryClient;
}

export function createSignedInWrapper(queryClient: QueryClient) {
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <AppAuthProvider>
          <SignedIn>{children}</SignedIn>
        </AppAuthProvider>
      </QueryClientProvider>
    );
  };
}
