import type { RouteLocationNormalizedLoaded } from "vue-router";

/**
 * The road id in a route's URL. Only /road and /explore carry one, and
 * route.params is a union across every page, so "road" narrows it.
 */
export function routeRoad(
  to: Pick<RouteLocationNormalizedLoaded, "params">,
): string | undefined {
  return "road" in to.params ? to.params.road : undefined;
}
