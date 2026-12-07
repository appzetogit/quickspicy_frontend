/**
 * go_router-style navigation on top of React Navigation, so call sites port 1:1:
 *
 *   context.push('/orders/track/$id')        → router.push(`/orders/track/${id}`)
 *   context.push(RouteNames.chat, extra: a)  → router.push(RouteNames.chat, a)
 *   final r = await context.push<T>(...)     → const r = await router.push<T>(...)
 *   context.go(RouteNames.home)              → router.go(RouteNames.home)
 *   context.pop(result) / Navigator.pop      → router.pop(result)
 *   context.canPop()                         → router.canPop()
 *   context.pushReplacement / replace        → router.replace(location, extra)
 *   GoRouterState.of(context)                → useGoRouterState()
 *   router.routerDelegate.currentConfiguration.uri.path → useCurrentPath() / router.currentPath
 *
 * `router` is a module singleton; `useRouter()` returns the same object for
 * code that prefers a hook.
 */
import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  CommonActions,
  StackActions,
  createNavigationContainerRef,
  type NavigationState,
  type PartialState,
} from '@react-navigation/native';

export const navigationRef = createNavigationContainerRef<any>();

export interface GoRouterState {
  /** Full location string, e.g. "/orders/track/123?x=1". */
  location: string;
  uri: { path: string; queryParameters: Record<string, string> };
  pathParameters: Record<string, string>;
  extra: any;
  /** The path that matched (go_router's matchedLocation). */
  matchedLocation: string;
}

export interface RouteDef {
  /** Unique screen name. */
  name: string;
  /** go_router path pattern, e.g. "/orders/track/:id". */
  path: string;
  /** Index in the bottom-nav shell if this is a tab route. */
  tab?: number;
  build: (state: GoRouterState) => React.ReactElement;
}

export const SHELL = 'Shell';

let routes: RouteDef[] = [];
export function registerRoutes(defs: RouteDef[]) {
  routes = defs;
}
export function tabRoutes() {
  return routes.filter((r) => r.tab !== undefined).sort((a, b) => a.tab! - b.tab!);
}
export function stackRoutes() {
  return routes.filter((r) => r.tab === undefined);
}

export function parseLocation(location: string): { path: string; query: Record<string, string> } {
  const [rawPath, rawQuery = ''] = location.split('?');
  const path = rawPath.length > 1 ? rawPath.replace(/\/+$/, '') : rawPath || '/';
  const query: Record<string, string> = {};
  rawQuery
    .split('&')
    .filter(Boolean)
    .forEach((kv) => {
      const [k, v = ''] = kv.split('=');
      query[decodeURIComponent(k)] = decodeURIComponent(v.replace(/\+/g, ' '));
    });
  return { path, query };
}

function matchPattern(pattern: string, path: string): Record<string, string> | null {
  const p = pattern.split('/').filter(Boolean);
  const s = path.split('/').filter(Boolean);
  if (p.length !== s.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < p.length; i++) {
    if (p[i].startsWith(':')) params[p[i].slice(1)] = decodeURIComponent(s[i]);
    else if (p[i] !== s[i]) return null;
  }
  return params;
}

export function matchLocation(location: string): { def: RouteDef; state: GoRouterState } | null {
  const { path, query } = parseLocation(location);
  for (const def of routes) {
    const params = matchPattern(def.path, path);
    if (params) {
      return {
        def,
        state: {
          location,
          uri: { path, queryParameters: query },
          pathParameters: params,
          extra: undefined,
          matchedLocation: path,
        },
      };
    }
  }
  return null;
}

/** Builds a location with query parameters (Dart `Uri(path:, queryParameters:)`). */
export function buildLocation(path: string, queryParameters?: Record<string, string | number | boolean | null | undefined>) {
  const q = Object.entries(queryParameters ?? {})
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
  return q ? `${path}?${q}` : path;
}

// ---- push() result plumbing -------------------------------------------------

let nextRid = 1;
const pending = new Map<number, (v: any) => void>();
export function _resolveRoute(rid: number | undefined, value: any) {
  if (!rid) return;
  const r = pending.get(rid);
  if (r) {
    pending.delete(rid);
    r(value);
  }
}

// ---- Current path tracking ---------------------------------------------------

const pathListeners = new Set<(p: string) => void>();
let currentPath = '/';

function focusedLeaf(state: NavigationState | PartialState<NavigationState> | undefined): any {
  if (!state || state.index === undefined || !state.routes) return undefined;
  const route: any = state.routes[state.index];
  if (route?.state) return focusedLeaf(route.state) ?? route;
  return route;
}

export function _onNavigationStateChange() {
  const leaf = focusedLeaf(navigationRef.getRootState() as any);
  let path = '/';
  if (leaf?.params?.location) path = parseLocation(leaf.params.location).path;
  else if (leaf?.name === SHELL || tabRoutes().some((t) => t.name === leaf?.name)) {
    const t = tabRoutes().find((x) => x.name === leaf?.name) ?? tabRoutes()[0];
    path = t?.path ?? '/';
  } else {
    const def = routes.find((r) => r.name === leaf?.name);
    if (def) path = def.path;
  }
  if (path !== currentPath) {
    currentPath = path;
    pathListeners.forEach((l) => l(path));
  }
}

export function useCurrentPath(): string {
  const [p, setP] = useState(currentPath);
  useEffect(() => {
    pathListeners.add(setP);
    setP(currentPath);
    return () => {
      pathListeners.delete(setP);
    };
  }, []);
  return p;
}

// ---- Router -------------------------------------------------------------------

function whenReady(fn: () => void) {
  if (navigationRef.isReady()) fn();
  else {
    const t = setInterval(() => {
      if (navigationRef.isReady()) {
        clearInterval(t);
        fn();
      }
    }, 16);
  }
}

function shellInStack(): boolean {
  const root = navigationRef.getRootState();
  return !!root?.routes.some((r) => r.name === SHELL);
}

function goToTab(def: RouteDef, location: string, extra: any, reset: boolean) {
  const params = { location, extra };
  if (reset || !shellInStack()) {
    navigationRef.dispatch(
      CommonActions.reset({
        index: 0,
        routes: [{ name: SHELL, state: { index: def.tab!, routes: tabRoutes().map((t) => ({ name: t.name, params: t === def ? params : undefined })) } }],
      }),
    );
    return;
  }
  navigationRef.dispatch(StackActions.popTo(SHELL));
  navigationRef.navigate(SHELL, { screen: def.name, params });
}

export const router = {
  get currentPath() {
    return currentPath;
  },

  /** Pushes [location]; resolves with the value passed to `pop(result)`. */
  push<T = any>(location: string, extra?: any): Promise<T | undefined> {
    return new Promise((resolve) => {
      whenReady(() => {
        const m = matchLocation(location);
        if (!m) {
          console.warn(`[router] no route for ${location}`);
          resolve(undefined);
          return;
        }
        if (m.def.tab !== undefined) {
          goToTab(m.def, location, extra, false);
          resolve(undefined);
          return;
        }
        const rid = nextRid++;
        pending.set(rid, resolve);
        navigationRef.dispatch(StackActions.push(m.def.name, { location, extra, __rid: rid }));
      });
    });
  },

  /** Replaces the whole stack with [location] (go_router `go`). */
  go(location: string, extra?: any) {
    whenReady(() => {
      const m = matchLocation(location);
      if (!m) {
        console.warn(`[router] no route for ${location}`);
        return;
      }
      if (m.def.tab !== undefined) {
        goToTab(m.def, location, extra, !shellInStack());
        return;
      }
      // A non-tab route reached by `go` sits on top of the shell when it is a
      // child of the shell's world (go_router's parentNavigatorKey: root);
      // splash/login/otp replace everything.
      // Signed-out screens too: under them the shell renders nothing (no
      // session), so Back would land on a blank white page.
      const standalone = [
        '/', '/login', '/otp', '/profile-setup',
        '/onboarding', '/register', '/register/success', '/application-status',
      ].includes(m.def.path);
      navigationRef.dispatch(
        CommonActions.reset({
          index: standalone ? 0 : 1,
          routes: standalone
            ? [{ name: m.def.name, params: { location, extra } }]
            : [{ name: SHELL }, { name: m.def.name, params: { location, extra } }],
        }),
      );
    });
  },

  /** Replaces the top route. */
  replace(location: string, extra?: any) {
    whenReady(() => {
      const m = matchLocation(location);
      if (!m) return;
      if (m.def.tab !== undefined) {
        goToTab(m.def, location, extra, false);
        return;
      }
      navigationRef.dispatch(StackActions.replace(m.def.name, { location, extra }));
    });
  },
  pushReplacement(location: string, extra?: any) {
    router.replace(location, extra);
  },

  canPop(): boolean {
    if (!navigationRef.isReady()) return false;
    const root = navigationRef.getRootState();
    return (root?.index ?? 0) > 0;
  },

  pop(result?: any) {
    if (!navigationRef.isReady()) return;
    const leaf: any = navigationRef.getCurrentRoute();
    _resolveRoute(leaf?.params?.__rid, result);
    if (router.canPop()) navigationRef.dispatch(StackActions.pop());
  },

  /** Pops until [predicate] (by path) is on top. */
  popUntil(predicate: (path: string) => boolean) {
    while (router.canPop() && !predicate(currentPath)) {
      router.pop();
      _onNavigationStateChange();
    }
  },

  /** StatefulNavigationShell.goBranch(index). */
  goBranch(index: number) {
    const def = tabRoutes()[index];
    if (def) router.go(def.path);
  },
};

export type GoRouter = typeof router;

export function useRouter(): GoRouter {
  return router;
}

// ---- Route state context ------------------------------------------------------------

const RouteStateContext = createContext<GoRouterState | null>(null);
export const RouteStateProvider = RouteStateContext.Provider;

/** GoRouterState.of(context) */
export function useGoRouterState(): GoRouterState {
  const s = useContext(RouteStateContext);
  if (!s) throw new Error('useGoRouterState used outside a route');
  return s;
}
