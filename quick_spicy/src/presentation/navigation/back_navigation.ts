import { router } from '../../ui/router';
import { RouteNames } from './route_names';

/**
 * `context.backOr(fallback)`: a back action that always does something — pops
 * when there is history, otherwise `go`es to [fallbackRoute].
 */
export function backOr(fallbackRoute: string = RouteNames.home) {
  if (router.canPop()) router.pop();
  else router.go(fallbackRoute);
}
