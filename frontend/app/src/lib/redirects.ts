import { redirect } from "@tanstack/react-router";

import { WORKSPACE_NAV_ITEMS } from "@/lib/navigation";

export function redirectToQueue(queueId: string): never {
  throw redirect({ href: `/queues?queue_id=${queueId}`, replace: true });
}

export function redirectToPosts(): never {
  throw redirect({ to: "/posts", replace: true });
}

export function redirectToBillingSettings(): never {
  throw redirect({ href: "/settings?section=billing", replace: true });
}

export function redirectToSignIn(redirectTo: string): never {
  throw redirect({ to: "/sign-in", replace: true, search: { redirect: redirectTo } });
}

function hashSuffix(hash: string): string {
  return hash ? `#${hash}` : "";
}

export function redirectToSignUp(searchStr: string, hash: string): never {
  const search = new URLSearchParams(searchStr);
  search.set("signup", "1");
  throw redirect({ href: `/sign-in?${search.toString()}${hashSuffix(hash)}`, replace: true });
}

export function redirectToCanonicalWorkspacePath(
  pathname: string,
  searchStr: string,
  hash: string,
): void {
  const [firstSegment, ...rest] = pathname.slice(1).split("/");
  const item = WORKSPACE_NAV_ITEMS.find(
    (navItem) => navItem.id.toLowerCase() === firstSegment.toLowerCase(),
  );
  if (!item || firstSegment === item.id) return;
  const suffix = rest.length > 0 ? `/${rest.join("/")}` : "";
  throw redirect({
    href: `${item.path}${suffix}${searchStr}${hashSuffix(hash)}`,
    replace: true,
  });
}
