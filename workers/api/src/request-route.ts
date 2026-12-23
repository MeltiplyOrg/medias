import { matchedRoutes } from "hono/route";

export function observabilityRoute(c: Parameters<typeof matchedRoutes>[0]): string {
  const routes = matchedRoutes(c);
  for (let index = routes.length - 1; index >= 0; index -= 1) {
    const route = routes[index]?.path;
    if (route && !route.endsWith("*")) return route;
  }
  return "/unmatched";
}
